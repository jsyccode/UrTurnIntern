import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { documentKindSchema, updateDocumentKindSchema } from "./documentSchema.js";
import {
  deleteDocument,
  listDocuments,
  updateDocumentKind,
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
    // multer's `upload.array("files")` populates `req.files`; other form
    // fields (like `kind`) land in `req.body` as usual.
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new Error("No files provided");

    const kindResult = documentKindSchema.safeParse(req.body?.kind ?? "other");
    const kind = kindResult.success ? kindResult.data : "other";
    if (kind === "resume" && files.length > 1) {
      throw new Error("Only one file can be uploaded as the resume at a time");
    }

    const applicationId = getApplicationIdParam(req);
    const documents = [];
    for (const file of files) {
      documents.push(await uploadDocument(req.user.id, applicationId, file, kind));
    }
    res.status(201).json({ documents });
  } catch (err) {
    next(err);
  }
}

export async function updateDocumentKindHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const documentId = req.params.documentId;
    if (typeof documentId !== "string" || documentId.length === 0) {
      throw new Error("Missing document id");
    }
    const body = updateDocumentKindSchema.parse(req.body);
    const document = await updateDocumentKind(
      req.user.id,
      getApplicationIdParam(req),
      documentId,
      body.kind
    );
    res.json({ document });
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
