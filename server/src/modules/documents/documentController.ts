import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  deleteDocument,
  listDocuments,
  uploadDocument,
} from "./documentService.js";

function getApplicationIdParam(req: AuthenticatedRequest): string {
  const id = req.params.applicationId;
  if (typeof id !== "string" || id.length === 0) throw new Error("Missing application id");
  return id;
}

export async function listDocumentsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const documents = await listDocuments(req.user.id, getApplicationIdParam(req));
    res.json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function uploadDocumentsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // multer's `upload.array("files")` populates `req.files`.
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new Error("No files provided");

    const applicationId = getApplicationIdParam(req);
    const documents = [];
    for (const file of files) {
      documents.push(await uploadDocument(req.user.id, applicationId, file));
    }
    res.status(201).json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function deleteDocumentHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const documentId = req.params.documentId;
    if (typeof documentId !== "string" || documentId.length === 0) {
      throw new Error("Missing document id");
    }
    await deleteDocument(req.user.id, getApplicationIdParam(req), documentId);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
