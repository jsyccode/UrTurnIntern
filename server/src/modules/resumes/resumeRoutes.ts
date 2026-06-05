import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createResumeHandler,
  deleteResumeHandler,
  getResumeHandler,
  listResumesHandler,
  matchAnalysisHandler,
  parseResumeHandler,
  updateResumeHandler,
} from "./resumeController.js";

export const resumesRouter = Router();

resumesRouter.use(requireAuth);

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

resumesRouter.get("/", wrap(listResumesHandler));
resumesRouter.post("/", wrap(createResumeHandler));
// `/parse` must be declared before `/:id` routes so it isn't captured as an id.
resumesRouter.post("/parse", parseUpload.array("files", 1), wrap(parseResumeHandler));
resumesRouter.get("/:id", wrap(getResumeHandler));
resumesRouter.patch("/:id", wrap(updateResumeHandler));
resumesRouter.delete("/:id", wrap(deleteResumeHandler));
resumesRouter.post("/:id/match-analysis", wrap(matchAnalysisHandler));

// Phase 4 adds: resumesRouter.post("/:id/tailor-section", wrap(tailorSectionHandler))
