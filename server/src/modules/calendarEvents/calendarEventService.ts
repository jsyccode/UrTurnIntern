import { supabaseAdmin } from "../../lib/supabase.js";
import type {
  CalendarEventDto,
  CalendarEventRow,
  CreateCalendarEventInput,
  UpdateCalendarEventInput,
} from "./calendarEventTypes.js";

// Service layer for calendar events. Uses `supabaseAdmin` (service key) but
// scopes every query by `user_id` to enforce per-user isolation at the
// application level, matching the applications module.

export function toDto(row: CalendarEventRow): CalendarEventDto {
  // Map database row column names to the DTO shape consumed by the API.
  return {
    id: row.id,
    applicationId: row.application_id,
    title: row.title,
    description: row.description,
    eventType: row.event_type,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    allDay: row.all_day,
    status: row.status,
    googleEventId: row.google_event_id,
    needsReview: row.needs_review,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listCalendarEvents(
  userId: string
): Promise<CalendarEventDto[]> {
  // All events for the user, earliest first (the calendar groups them by date).
  const { data, error } = await supabaseAdmin
    .from("calendar_events")
    .select("*")
    .eq("user_id", userId)
    .order("starts_at", { ascending: true });

  if (error) throw new Error(error.message);
  return (data as CalendarEventRow[]).map(toDto);
}

export async function getCalendarEvent(
  userId: string,
  eventId: string
): Promise<CalendarEventDto | null> {
  // Single event scoped to the user — used before delete to learn whether it was
  // pushed to Google (so the Google copy can be cleaned up too).
  const { data, error } = await supabaseAdmin
    .from("calendar_events")
    .select("*")
    .eq("id", eventId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? toDto(data as CalendarEventRow) : null;
}

export async function createCalendarEvent(
  userId: string,
  input: CreateCalendarEventInput
): Promise<CalendarEventDto> {
  // Normalize optional fields to known values so DB columns are explicit.
  const { data, error } = await supabaseAdmin
    .from("calendar_events")
    .insert({
      user_id: userId,
      application_id: input.applicationId ?? null,
      title: input.title,
      description: input.description ?? null,
      event_type: input.eventType ?? "manual",
      starts_at: input.startsAt,
      ends_at: input.endsAt ?? null,
      all_day: input.allDay ?? false,
      status: input.status ?? "confirmed",
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return toDto(data as CalendarEventRow);
}

export async function updateCalendarEvent(
  userId: string,
  eventId: string,
  input: UpdateCalendarEventInput
): Promise<CalendarEventDto> {
  // Only patch provided fields so we never overwrite columns unintentionally.
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.eventType !== undefined) patch.event_type = input.eventType;
  if (input.applicationId !== undefined) patch.application_id = input.applicationId;
  if (input.startsAt !== undefined) patch.starts_at = input.startsAt;
  if (input.endsAt !== undefined) patch.ends_at = input.endsAt;
  if (input.allDay !== undefined) patch.all_day = input.allDay;
  if (input.status !== undefined) patch.status = input.status;
  if (input.needsReview !== undefined) patch.needs_review = input.needsReview;

  const { data, error } = await supabaseAdmin
    .from("calendar_events")
    .update(patch)
    .eq("id", eventId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Calendar event not found");
  return toDto(data as CalendarEventRow);
}

export async function deleteCalendarEvent(
  userId: string,
  eventId: string
): Promise<void> {
  // Delete the row only if it belongs to the authenticated user.
  const { error } = await supabaseAdmin
    .from("calendar_events")
    .delete()
    .eq("id", eventId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}
