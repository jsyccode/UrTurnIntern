import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  callbackMailHandler,
  connectMailHandler,
  disconnectMailHandler,
  listMailNotificationsHandler,
  markMailNotificationReadHandler,
  resolveMailSuggestionHandler,
  scanMailHandler,
  statusMailHandler,
} from "./googleMailController.js";

export const googleMailRouter = Router();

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

googleMailRouter.get("/callback", callbackMailHandler);
googleMailRouter.post("/connect", requireAuth, wrap(connectMailHandler));
googleMailRouter.get("/status", requireAuth, wrap(statusMailHandler));
googleMailRouter.delete("/connect", requireAuth, wrap(disconnectMailHandler));
googleMailRouter.post("/scan", requireAuth, wrap(scanMailHandler));
googleMailRouter.get("/notifications", requireAuth, wrap(listMailNotificationsHandler));
googleMailRouter.patch(
  "/notifications/:id/read",
  requireAuth,
  wrap(markMailNotificationReadHandler)
);
googleMailRouter.post(
  "/notifications/:id/suggestion",
  requireAuth,
  wrap(resolveMailSuggestionHandler)
);
