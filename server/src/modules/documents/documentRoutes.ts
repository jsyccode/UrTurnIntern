import { Router } from "express";
import multer from "multer";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  deleteDocumentHandler,
  listDocumentsHandler,
  updateDocumentKindHandler,
  uploadDocumentsHandler,
} from "./documentController.js";

export const documentsRouter = Router();

documentsRouter.use(requireAuth);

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

documentsRouter.get("/:applicationId", asyncHandler(listDocumentsHandler));
documentsRouter.post("/:applicationId", upload.array("files", 10), asyncHandler(uploadDocumentsHandler));
documentsRouter.patch("/:applicationId/:documentId", asyncHandler(updateDocumentKindHandler));
documentsRouter.delete("/:applicationId/:documentId", asyncHandler(deleteDocumentHandler));
