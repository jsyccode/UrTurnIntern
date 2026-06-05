import { z } from "zod";
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { createResumeSchema, updateResumeSchema } from "./resumeSchema.js";
import {
  createResume,
  deleteResume,
  getResume,
  listResumes,
  updateResume,
} from "./resumeService.js";
import { getJobContextForApplication } from "../jobContexts/jobContextService.js";
import { matchResumeToJobContext } from "./matchService.js";
import { parseResumeWithAi } from "../ai/resumeParseAiService.js";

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

const matchAnalysisSchema = z.object({ applicationId: z.string().uuid() });

export async function matchAnalysisHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { applicationId } = matchAnalysisSchema.parse(req.body);
    const resume = await getResume(req.user.id, getIdParam(req));
    const jobContext = await getJobContextForApplication(req.user.id, applicationId);
    if (!jobContext || jobContext.status !== "ready") {
      res.status(400).json({ error: "Analyze the job description for this application first" });
      return;
    }
    const analysis = matchResumeToJobContext(resume.resumeJson, jobContext.contextJson);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
}
