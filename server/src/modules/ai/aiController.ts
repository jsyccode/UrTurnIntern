import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { env } from "../../config/env.js";
import { capForModel, getRemaining } from "./aiUsageService.js";

// Remaining free-tier AI actions for the current Pacific day, per model bucket (they're separate
// free-tier pools). "tailoring" is the GEMINI_MODEL bucket — tailor-chat, résumé parsing, AND the
// match judge (GEMINI_JUDGE_MODEL defaults to the same model), so it's the bucket that drives the
// "N left today" the client shows by the tailor Send button. "scoring" is the GEMINI_PARSE_MODEL
// bucket — JD parsing.
export async function aiBudgetHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const [tailoring, scoring] = await Promise.all([
      getRemaining(env.GEMINI_MODEL),
      getRemaining(env.GEMINI_PARSE_MODEL),
    ]);
    res.json({
      tailoring: { remaining: tailoring, cap: capForModel(env.GEMINI_MODEL) },
      scoring: { remaining: scoring, cap: capForModel(env.GEMINI_PARSE_MODEL) },
    });
  } catch (err) {
    next(err);
  }
}
