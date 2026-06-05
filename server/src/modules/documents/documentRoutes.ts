import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  deleteDocumentHandler,
  listDocumentsHandler,
  uploadDocumentsHandler,
} from "./documentController.js";

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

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

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

// Buffer uploads in memory; the service streams them straight to Supabase Storage.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 }, // 10 MB per file, 10 files
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

documentsRouter.get("/:applicationId", wrap(listDocumentsHandler));
documentsRouter.post("/:applicationId", upload.array("files", 10), wrap(uploadDocumentsHandler));
documentsRouter.delete("/:applicationId/:documentId", wrap(deleteDocumentHandler));
