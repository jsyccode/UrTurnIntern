import { Router } from "express";
import { requireAuth } from "../auth/authMiddleware.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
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

calendarEventsRouter.get("/", asyncHandler(listHandler));
calendarEventsRouter.post("/", asyncHandler(createHandler));
calendarEventsRouter.patch("/:id", asyncHandler(updateHandler));
calendarEventsRouter.delete("/:id", asyncHandler(deleteHandler));
