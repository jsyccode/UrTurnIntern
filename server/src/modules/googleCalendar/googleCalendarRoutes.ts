import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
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

// The OAuth callback is a top-level browser redirect from Google, so it is NOT
// authenticated (no bearer token). Everything else requires an app user.
googleCalendarRouter.get("/callback", callbackHandler);
googleCalendarRouter.post("/connect", requireAuth, asyncHandler(connectHandler));
googleCalendarRouter.get("/status", requireAuth, asyncHandler(statusHandler));
googleCalendarRouter.delete("/connect", requireAuth, asyncHandler(disconnectHandler));
googleCalendarRouter.post("/sync", requireAuth, asyncHandler(syncHandler));
googleCalendarRouter.post("/check-conflicts", requireAuth, asyncHandler(checkConflictsHandler));
