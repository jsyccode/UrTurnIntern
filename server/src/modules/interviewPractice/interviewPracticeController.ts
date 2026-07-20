import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { evaluateInterviewPracticeSchema } from "./interviewPracticeSchema.js";
import {
  createInterviewPracticeSession,
  evaluateInterviewPracticeSession,
} from "./interviewPracticeService.js";

function getApplicationId(req: AuthenticatedRequest): string {
  const applicationId = req.params.applicationId;
  if (typeof applicationId !== "string" || applicationId.length === 0) {
    throw new Error("Missing application id");
  }
  return applicationId;
}

export async function createInterviewPracticeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const session = await createInterviewPracticeSession(req.user.id, getApplicationId(req));
    res.json({ session });
  } catch (err) {
    next(err);
  }
}

export async function evaluateInterviewPracticeHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = evaluateInterviewPracticeSchema.parse(req.body);
    const feedback = await evaluateInterviewPracticeSession(
      req.user.id,
      getApplicationId(req),
      body.answers
    );
    res.json({ feedback });
  } catch (err) {
    next(err);
  }
}
