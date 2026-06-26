import type { ApplicationStatus } from '@/features/applications/types'

export type CalendarEventType = 'deadline' | 'interview' | 'manual'
export type CalendarEventStatus = 'proposed' | 'confirmed'

// Mirrors the server CalendarEventDto (camelCase). The client fetches these
// through the backend API (not Supabase directly), like the rest of the app.
export interface CalendarEvent {
  id: string
  applicationId: string | null
  title: string
  description: string | null
  eventType: CalendarEventType
  startsAt: string
  endsAt: string | null
  allDay: boolean
  status: CalendarEventStatus
  googleEventId: string | null
  needsReview: boolean
  createdAt: string
  updatedAt: string
}

// A calendar event enriched for display with the kanban status of its linked
// application (if any). Drives the calendar's colours.
export interface CalendarDisplayEvent extends CalendarEvent {
  applicationStatus?: ApplicationStatus | null
}

export interface CreateCalendarEventInput {
  title: string
  description?: string | null
  eventType?: CalendarEventType
  applicationId?: string | null
  startsAt: string
  endsAt?: string | null
  allDay?: boolean
  status?: CalendarEventStatus
  // Set by the server's connect-time conflict sweep; the client only ever
  // clears it (to dismiss a review).
  needsReview?: boolean
}
