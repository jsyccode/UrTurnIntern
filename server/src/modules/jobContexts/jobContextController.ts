import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { analyzeJobSchema } from "./jobContextSchema.js";
import {
  analyzeJobDescription,
  getJobContextForApplication,
} from "./jobContextService.js";

function getApplicationIdParam(req: AuthenticatedRequest): string {
  const id = req.params.applicationId;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing application id");
  return id;
}

export async function getJobContextHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const jobContext = await getJobContextForApplication(
      req.user.id,
      getApplicationIdParam(req)
    );
    res.json({ jobContext });
  } catch (err) {
    next(err);
  }
}

export async function analyzeJobContextHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = analyzeJobSchema.parse(req.body);
    const jobContext = await analyzeJobDescription(
      req.user.id,
      getApplicationIdParam(req),
      body.sourceUrl ?? null,
      body.pastedJobDescription
    );
    res.json({ jobContext });
  } catch (err) {
    next(err);
  }
}
