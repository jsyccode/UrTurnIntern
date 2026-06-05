import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  analyzeJobContextHandler,
  getJobContextHandler,
} from "./jobContextController.js";

export const jobContextsRouter = Router();

jobContextsRouter.use(requireAuth);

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

jobContextsRouter.get("/:applicationId", wrap(getJobContextHandler));
jobContextsRouter.post("/:applicationId", wrap(analyzeJobContextHandler));
