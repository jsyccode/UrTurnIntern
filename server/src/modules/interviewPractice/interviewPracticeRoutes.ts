import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  createInterviewPracticeHandler,
  evaluateInterviewPracticeHandler,
} from "./interviewPracticeController.js";

export const interviewPracticeRouter = Router();

interviewPracticeRouter.use(requireAuth);

interviewPracticeRouter.post("/:applicationId", asyncHandler(createInterviewPracticeHandler));
interviewPracticeRouter.post(
  "/:applicationId/evaluate",
  asyncHandler(evaluateInterviewPracticeHandler)
);
