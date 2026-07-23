import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import { bootstrapHandler, disconnectAllHandler } from "./googleBootstrapController.js";

// Router for /api/google (the combined sign-in bootstrap + disconnect;
// distinct from the per-feature /api/google-calendar and /api/google-mail
// routers, which still exist for their own status/scan/etc endpoints).
export const googleBootstrapRouter = Router();

googleBootstrapRouter.post("/bootstrap", requireAuth, asyncHandler(bootstrapHandler));
googleBootstrapRouter.post("/disconnect", requireAuth, asyncHandler(disconnectAllHandler));
