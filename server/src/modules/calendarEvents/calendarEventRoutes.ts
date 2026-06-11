import { Router, type Request, type Response, type NextFunction } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createHandler,
  deleteHandler,
  listHandler,
  updateHandler,
} from "./calendarEventController.js";

// Router for /api/calendar-events. `requireAuth` is applied to every route so
// each handler runs only for authenticated requests and can read `req.user.id`.
export const calendarEventsRouter = Router();

calendarEventsRouter.use(requireAuth);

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

calendarEventsRouter.get("/", wrap(listHandler));
calendarEventsRouter.post("/", wrap(createHandler));
calendarEventsRouter.patch("/:id", wrap(updateHandler));
calendarEventsRouter.delete("/:id", wrap(deleteHandler));
