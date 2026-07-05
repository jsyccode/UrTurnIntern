export type CalendarEventType = "deadline" | "interview" | "manual";
export type CalendarEventStatus = "proposed" | "confirmed";

// Shape of a row in the `calendar_events` table (snake_case columns).
export type CalendarEventRow = {
  id: string;
  user_id: string;
  application_id: string | null;
  title: string;
  description: string | null;
  event_type: CalendarEventType;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  status: CalendarEventStatus;
  google_event_id: string | null;
  needs_review: boolean;
  created_at: string;
  updated_at: string;
};

// Shape returned by the API (camelCase) and consumed by the client.
export type CalendarEventDto = {
  id: string;
  applicationId: string | null;
  title: string;
  description: string | null;
  eventType: CalendarEventType;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  status: CalendarEventStatus;
  googleEventId: string | null;
  needsReview: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateCalendarEventInput = {
  title: string;
  description?: string | null;
  eventType?: CalendarEventType;
  applicationId?: string | null;
  startsAt: string;
  endsAt?: string | null;
  allDay?: boolean;
  status?: CalendarEventStatus;
};

export type UpdateCalendarEventInput = Partial<CreateCalendarEventInput> & {
  needsReview?: boolean;
};
