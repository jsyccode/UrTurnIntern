import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import {
  createHandler,
  deleteHandler,
  listHandler,
  statusHistoryHandler,
  updateHandler,
} from "./applicationController.js";

// Router for /api/applications.
// Notes:
// - `applicationsRouter.use(requireAuth)` applies the auth middleware to all
//   routes, so every handler will run only for authenticated requests.
// - Each controller expects an `AuthenticatedRequest` (so it can access
//   `req.user.id`). We use `asyncHandler` to coerce the plain `Request` type
//   into `AuthenticatedRequest` after the middleware has run.
export const applicationsRouter = Router();

applicationsRouter.use(requireAuth);

applicationsRouter.get("/", asyncHandler(listHandler));
applicationsRouter.post("/", asyncHandler(createHandler));
applicationsRouter.get("/:id/status-history", asyncHandler(statusHistoryHandler));
applicationsRouter.patch("/:id", asyncHandler(updateHandler));
applicationsRouter.delete("/:id", asyncHandler(deleteHandler));
