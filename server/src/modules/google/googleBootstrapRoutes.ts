import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { bootstrapHandler } from "./googleBootstrapController.js";

// Router for /api/google (the combined-sign-in bootstrap; distinct from the
// per-feature /api/google-calendar and /api/google-mail routers).
export const googleBootstrapRouter = Router();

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

googleBootstrapRouter.post("/bootstrap", requireAuth, wrap(bootstrapHandler));
