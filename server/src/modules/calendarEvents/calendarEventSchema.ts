import { z } from "zod";

export const calendarEventTypeSchema = z.enum([
  "deadline",
  "interview",
  "manual",
]);

export const calendarEventStatusSchema = z.enum(["proposed", "confirmed"]);

// Accept full ISO timestamps, which is what the client sends via
// `Date.toISOString()`. `offset: true` also allows explicit `+hh:mm` offsets.
const isoDateTime = z.string().datetime({ offset: true });

export const createCalendarEventSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().max(5000).nullish(),
  eventType: calendarEventTypeSchema.default("manual"),
  applicationId: z.string().uuid().nullish(),
  startsAt: isoDateTime,
  endsAt: isoDateTime.nullish(),
  allDay: z.boolean().default(false),
  status: calendarEventStatusSchema.default("confirmed"),
});

export const updateCalendarEventSchema = createCalendarEventSchema.partial().extend({
  // `needsReview` is set by the server (connect-time conflict sweep), but the
  // client may clear it to dismiss a review from the calendar's review list.
  needsReview: z.boolean().optional(),
});

export type CreateCalendarEventBody = z.infer<typeof createCalendarEventSchema>;
export type UpdateCalendarEventBody = z.infer<typeof updateCalendarEventSchema>;
