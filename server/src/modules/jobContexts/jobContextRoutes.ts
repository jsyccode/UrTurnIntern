import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  analyzeJobContextHandler,
  getJobContextHandler,
} from "./jobContextController.js";

export const jobContextsRouter = Router();

jobContextsRouter.use(requireAuth);

jobContextsRouter.get("/:applicationId", asyncHandler(getJobContextHandler));
jobContextsRouter.post("/:applicationId", asyncHandler(analyzeJobContextHandler));
