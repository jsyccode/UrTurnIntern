import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  callbackMailHandler,
  connectMailHandler,
  disconnectMailHandler,
  getUnreadMailNotificationCountHandler,
  listMailNotificationsHandler,
  markAllMailNotificationsReadHandler,
  markMailNotificationReadHandler,
  resolveMailSuggestionHandler,
  scanMailHandler,
  statusMailHandler,
} from "./googleMailController.js";

export const googleMailRouter = Router();

googleMailRouter.get("/callback", callbackMailHandler);
googleMailRouter.post("/connect", requireAuth, asyncHandler(connectMailHandler));
googleMailRouter.get("/status", requireAuth, asyncHandler(statusMailHandler));
googleMailRouter.delete("/connect", requireAuth, asyncHandler(disconnectMailHandler));
googleMailRouter.post("/scan", requireAuth, asyncHandler(scanMailHandler));
googleMailRouter.get("/notifications", requireAuth, asyncHandler(listMailNotificationsHandler));
googleMailRouter.get(
  "/notifications/unread-count",
  requireAuth,
  asyncHandler(getUnreadMailNotificationCountHandler)
);
googleMailRouter.patch(
  "/notifications/read-all",
  requireAuth,
  asyncHandler(markAllMailNotificationsReadHandler)
);
googleMailRouter.patch(
  "/notifications/:id/read",
  requireAuth,
  asyncHandler(markMailNotificationReadHandler)
);
googleMailRouter.post(
  "/notifications/:id/suggestion",
  requireAuth,
  asyncHandler(resolveMailSuggestionHandler)
);
