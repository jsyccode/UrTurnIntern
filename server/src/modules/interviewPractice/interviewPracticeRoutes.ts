import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createInterviewPracticeHandler,
  evaluateInterviewPracticeHandler,
} from "./interviewPracticeController.js";

export const interviewPracticeRouter = Router();

interviewPracticeRouter.use(requireAuth);

const wrap =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);

interviewPracticeRouter.post("/:applicationId", wrap(createInterviewPracticeHandler));
interviewPracticeRouter.post("/:applicationId/evaluate", wrap(evaluateInterviewPracticeHandler));
