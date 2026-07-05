import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import {
  createCalendarEventSchema,
  updateCalendarEventSchema,
} from "./calendarEventSchema.js";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  updateCalendarEvent,
} from "./calendarEventService.js";
import { deleteGoogleEvent } from "../googleCalendar/googleSyncService.js";

// Controllers for CRUD operations on calendar events. These assume
// `requireAuth` already ran and `req.user.id` is available.

export async function listHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const events = await listCalendarEvents(req.user.id);
    res.json({ events });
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
    const body = createCalendarEventSchema.parse(req.body);
    const event = await createCalendarEvent(req.user.id, body);
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
}

function getIdParam(req: AuthenticatedRequest): string {
  const id = req.params.id;
  if (typeof id !== "string" || id.length === 0) {
    throw new Error("Missing calendar event id");
  }
  return id;
}

export async function updateHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const body = updateCalendarEventSchema.parse(req.body);
    const event = await updateCalendarEvent(req.user.id, getIdParam(req), body);
    res.json({ event });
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
    const id = getIdParam(req);
    // Read the event first so we can remove its Google copy (if any) after the
    // row is deleted — the reconcile sweep can't, since the google id lived on
    // the row that's now gone.
    const existing = await getCalendarEvent(req.user.id, id);
    await deleteCalendarEvent(req.user.id, id);
    if (existing?.googleEventId) {
      await deleteGoogleEvent(req.user.id, existing.googleEventId);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
