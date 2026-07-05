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
  getMatchLedger,
  saveMatchLedger,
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
// sent on a re-score that follows a tailoring edit. The scorer uses them ONLY as a memoization hint
// for the per-requirement cache (see requirementCacheKeys in llmMatchService): a solid full-credit
// match is pinned to its evidence section so an untouched-section edit doesn't re-grade it. No
// verdict is floored/frozen. Omitted on the first analysis and on an explicit "Re-analyse".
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

    // Resolve the truth ledger: a ledger in the body is the new source of truth (persist it);
    // otherwise reload the user's previously-saved decisions. Persistence failures are
    // non-fatal — the analysis still runs with the in-memory ledger.
    let ledgerEntries = bodyLedger ?? [];
    try {
      if (bodyLedger !== undefined) {
        await saveMatchLedger(req.user.id, resumeId, applicationId, bodyLedger);
      } else {
        ledgerEntries = await getMatchLedger(req.user.id, resumeId, applicationId);
      }
    } catch {
      // Ledger persistence is best-effort; fall back to whatever we have in memory.
    }
    const userLedger: UserLedger | undefined =
      ledgerEntries.length > 0 ? ledgerToMap(ledgerEntries) : undefined;

    // ── LLM-judged match (primary scorer) ───────────────────────────────────
    // Each requirement is graded met/partial/missing in small independent batches and MEMOIZED per
    // requirement, so the score is stable and a no-change re-score makes zero LLM calls. priorVerdicts
    // are a cache hint only (no freeze). See llmMatchService.ts.
    const analysis = await llmJudgeMatch(
      scoringResumeJson,
      jobContext.contextJson,
      userLedger,
      jobContext.sourceText,
      priorVerdicts,
      forceRescore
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
