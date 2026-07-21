import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createApplicationSchema,
  updateApplicationSchema,
} from "./applicationSchema.js";
import {
  createApplication,
  deleteApplication,
  getApplicationStatusHistory,
  listApplications,
  updateApplication,
} from "./applicationService.js";

// Controllers for CRUD operations on applications. These functions assume
// `requireAuth` already ran and `req.user.id` is available.

export async function listHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // Delegate to service layer; the service uses `supabaseAdmin` to query
    // rows belonging to the authenticated user.
    const apps = await listApplications(req.user.id);
    res.json({ applications: apps });
  } catch (err) {
    next(err);
  }
}

export async function createHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    // Validate incoming request body using the schema (zod or similar).
    const body = createApplicationSchema.parse(req.body);
    const app = await createApplication(req.user.id, body);
    res.status(201).json({ application: app });
  } catch (err) {
    next(err);
  }
}

function getIdParam(req: AuthenticatedRequest): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) {
    throw new Error("Missing application id");
  }
  return id;
}

export async function updateHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = updateApplicationSchema.parse(req.body);
    const app = await updateApplication(req.user.id, getIdParam(req), body);
    res.json({ application: app });
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await deleteApplication(req.user.id, getIdParam(req));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function statusHistoryHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const statusHistory = await getApplicationStatusHistory(req.user.id, getIdParam(req));
    res.json({ statusHistory });
  } catch (err) {
    next(err);
  }
}
