import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  createResumeHandler,
  deleteResumeHandler,
  getResumeHandler,
  listResumesHandler,
  matchAnalysisHandler,
  parseResumeHandler,
  tailorChatHandler,
  updateResumeHandler,
} from "./resumeController.js";

export const resumesRouter = Router();

resumesRouter.use(requireAuth);

// Upload buffer for the resume parser. PDFs go to Gemini natively; plain text is
// also accepted. Same memory-storage pattern as documentRoutes.
const ALLOWED_PARSE_MIME = new Set(["application/pdf", "text/plain"]);
const parseUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_PARSE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error(`Unsupported file type: ${file.mimetype}. Upload a PDF.`));
  },
});

resumesRouter.get("/", asyncHandler(listResumesHandler));
resumesRouter.post("/", asyncHandler(createResumeHandler));
// `/parse` must be declared before `/:id` routes so it isn't captured as an id.
resumesRouter.post("/parse", parseUpload.array("files", 1), asyncHandler(parseResumeHandler));
resumesRouter.get("/:id", asyncHandler(getResumeHandler));
resumesRouter.patch("/:id", asyncHandler(updateResumeHandler));
resumesRouter.delete("/:id", asyncHandler(deleteResumeHandler));
resumesRouter.post("/:id/match-analysis", asyncHandler(matchAnalysisHandler));
resumesRouter.post("/:id/tailor-chat", asyncHandler(tailorChatHandler));
