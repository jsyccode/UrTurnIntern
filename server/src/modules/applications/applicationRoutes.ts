import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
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
//   `req.user.id`). We use `wrap` to coerce the plain `Request` type into
//   `AuthenticatedRequest` after the middleware has run.
export const applicationsRouter = Router();

applicationsRouter.use(requireAuth);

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

applicationsRouter.get("/", wrap(listHandler));
applicationsRouter.post("/", wrap(createHandler));
applicationsRouter.get("/:id/status-history", wrap(statusHistoryHandler));
applicationsRouter.patch("/:id", wrap(updateHandler));
applicationsRouter.delete("/:id", wrap(deleteHandler));
