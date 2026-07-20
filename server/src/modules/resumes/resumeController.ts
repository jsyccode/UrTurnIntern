import { z } from "zod";
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { createResumeSchema, updateResumeSchema, resumeJsonSchema } from "./resumeSchema.js";
import {
  createResume,
  deleteResume,
  getResume,
  listResumes,
  updateResume,
} from "./resumeService.js";
import { getJobContextForApplication } from "../jobContexts/jobContextService.js";
import { llmJudgeMatch } from "./llmMatchService.js";
import { tailorChat } from "./tailorChatService.js";
import { parseResumeWithAi } from "../ai/resumeParseAiService.js";
import {
  ledgerSchema,
  ledgerToMap,
} from "./matchLedgerService.js";
import type { UserLedger } from "./matchService.js";

function getIdParam(req: AuthenticatedRequest): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing resume id");
  return id;
}

export async function listResumesHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const resumes = await listResumes(req.user.id);
    res.json({ resumes });
  } catch (err) {
    next(err);
  }
}

export async function getResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const resume = await getResume(req.user.id, getIdParam(req));
    res.json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function createResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = createResumeSchema.parse(req.body);
    const resume = await createResume(req.user.id, body);
    res.status(201).json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function updateResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = updateResumeSchema.parse(req.body);
    const resume = await updateResume(req.user.id, getIdParam(req), body);
    res.json({ resume });
  } catch (err) {
    next(err);
  }
}

export async function deleteResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await deleteResume(req.user.id, getIdParam(req));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// Parse an uploaded PDF (or pasted text) into a structured ResumeJson via Gemini.
// Stateless: returns the parsed JSON for the client to review and save; no DB write.
export async function parseResumeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const file = files[0];
    const text = typeof req.body?.text === "string" ? req.body.text : undefined;

    if (!file && (!text || text.trim().length === 0)) {
      res.status(400).json({ error: "Provide a PDF file or resume text" });
      return;
    }

    const resumeJson = await parseResumeWithAi({
      buffer: file?.buffer,
      mimeType: file?.mimetype,
      text,
    });
    res.json({ resumeJson });
  } catch (err) {
    next(err);
  }
}

// The client's CURRENT requirement verdicts (with the verbatim evidence snippet each one cited),
// sent on a re-score that follows a tailoring edit. The scorer uses them as the stability baseline:
// the per-requirement cache projection (requirementCacheKeys) plus the two noise guards
// (preserveMetVerdicts / preserveGapVerdicts in llmMatchService), so a verdict only moves when the
// résumé text relevant to it changed. Omitted on the first analysis and on an explicit "Re-analyse".
const priorVerdictSchema = z.object({
  key: z.string().min(1),
  state: z.enum(["explicit", "demonstrated", "partial", "unverified", "missing"]),
  section: z.string().optional(),
  evidence: z.string().optional(),
  reason: z.string().optional(),
  userVerdict: z.enum(["accepted", "rejected"]).optional(),
});

const matchAnalysisSchema = z.object({
  applicationId: z.string().uuid(),
  // Phase 3: optional user truth ledger. When present it is the user's CURRENT full set of
  // accept/reject decisions — it replaces the persisted ledger. When absent, the persisted
  // ledger is loaded so the analysis reloads with the user's prior decisions intact.
  userLedger: ledgerSchema.optional(),
  priorVerdicts: z.array(priorVerdictSchema).optional(),
  // When provided, score this resume JSON directly instead of the last-saved DB version.
  // Allows scoring unsaved edits without persisting them.
  resumeJson: resumeJsonSchema.optional(),
  // The résumé as it was at the LAST analysis — the text priorVerdicts were judged against. Sent
  // alongside priorVerdicts so the scorer can tell an upgrade earned by the edit (new evidence text)
  // from judge re-roll noise (evidence that already existed) — see preserveGapVerdicts.
  previousResumeJson: resumeJsonSchema.optional(),
  // The manual "Re-analyse" action: re-judge every requirement from scratch, bypassing the per-req
  // verdict cache (which would otherwise return identical verdicts for an unchanged résumé).
  forceRescore: z.boolean().optional(),
});

export async function matchAnalysisHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const {
      applicationId,
      userLedger: bodyLedger,
      priorVerdicts,
      resumeJson: clientResumeJson,
      previousResumeJson,
      forceRescore,
    } = matchAnalysisSchema.parse(req.body);
    const resumeId = getIdParam(req);
    // Always fetch from DB to verify ownership; prefer the client-supplied draft for scoring
    // so unsaved edits are reflected without persisting them.
    const resume = await getResume(req.user.id, resumeId);
    const scoringResumeJson = clientResumeJson ?? resume.resumeJson;
    const jobContext = await getJobContextForApplication(req.user.id, applicationId);
    if (!jobContext || jobContext.status !== "ready") {
      res.status(400).json({ error: "Analyze the job description for this application first" });
      return;
    }

    // The truth ledger is SESSION-ONLY, deliberately not persisted: "I have this" overrides the
    // verdict while the user works, but the résumé itself still needs the evidence — a fresh page
    // load should show the honest résumé-based verdicts again, not remembered overrides.
    const ledgerEntries = bodyLedger ?? [];
    const userLedger: UserLedger | undefined =
      ledgerEntries.length > 0 ? ledgerToMap(ledgerEntries) : undefined;

    // ── LLM-judged match (primary scorer) ───────────────────────────────────
    // Each requirement is graded met/partial/missing and MEMOIZED per requirement, so the score is
    // stable and a no-change re-score makes zero LLM calls. priorVerdicts (+ previousResumeJson) are
    // the stability baseline: a verdict only moves when the résumé text relevant to it changed — the
    // guards in llmMatchService.ts suppress judge re-roll noise in both directions.
    const analysis = await llmJudgeMatch(
      scoringResumeJson,
      jobContext.contextJson,
      userLedger,
      jobContext.sourceText,
      priorVerdicts,
      forceRescore,
      previousResumeJson
    );

    res.json({ analysis });
  } catch (err) {
    next(err);
  }
}

const tailorChatSchema = z.object({
  section: z.string().min(1).max(60),
  applicationId: z.string().uuid().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      })
    )
    .min(1)
    .max(40),
  // The specific weak/missing JD requirements the user is fixing in this section (from the score
  // report), so the assistant can target the exact bullet and know what scoring full requires.
  targetRequirements: z
    .array(
      z.object({
        label: z.string().min(1).max(200),
        evidence: z.string().max(2000).default(""),
        reason: z.string().max(500).default(""),
        state: z.enum(["weak", "missing"]),
      })
    )
    .max(20)
    .optional(),
});

export async function tailorChatHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { section, applicationId, messages, targetRequirements } = tailorChatSchema.parse(req.body);
    const resumeId = getIdParam(req);
    const resume = await getResume(req.user.id, resumeId);

    let jobContext = null;
    if (applicationId) {
      const ctx = await getJobContextForApplication(req.user.id, applicationId);
      if (ctx && ctx.status === "ready") jobContext = ctx.contextJson;
    }

    const result = await tailorChat({
      resume: resume.resumeJson,
      jobContext,
      section,
      messages,
      ...(targetRequirements ? { targetRequirements } : {}),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
