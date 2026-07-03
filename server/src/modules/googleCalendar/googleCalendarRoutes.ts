import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  callbackHandler,
  checkConflictsHandler,
  connectHandler,
  disconnectHandler,
  statusHandler,
  syncHandler,
} from "./googleCalendarController.js";

// Router for /api/google-calendar.
export const googleCalendarRouter = Router();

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

// The OAuth callback is a top-level browser redirect from Google, so it is NOT
// authenticated (no bearer token). Everything else requires an app user.
googleCalendarRouter.get("/callback", callbackHandler);
googleCalendarRouter.post("/connect", requireAuth, wrap(connectHandler));
googleCalendarRouter.get("/status", requireAuth, wrap(statusHandler));
googleCalendarRouter.delete("/connect", requireAuth, wrap(disconnectHandler));
googleCalendarRouter.post("/sync", requireAuth, wrap(syncHandler));
googleCalendarRouter.post("/check-conflicts", requireAuth, wrap(checkConflictsHandler));
