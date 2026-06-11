import type { Application } from '@/features/applications/types'
import type { CalendarDisplayEvent, CalendarEvent } from './types'

// Turn applications that have a deadline into read-only, all-day calendar
// events so existing deadlines appear on the calendar (with dots) without being
// copied into the DB. Synthetic ids are prefixed `deadline-` so the UI can
// treat them as read-only. Each carries its application's status for colouring.
export function applicationDeadlineEvents(applications: Application[]): CalendarDisplayEvent[] {
  return applications
    .filter((app) => Boolean(app.deadline))
    .map((app): CalendarDisplayEvent => {
      const deadline = app.deadline as string
      // Deadlines may be stored as `YYYY-MM-DD` or a full ISO timestamp.
      const startsAt =
        deadline.length === 10
          ? new Date(`${deadline}T00:00:00`).toISOString()
          : new Date(deadline).toISOString()
      return {
        id: `deadline-${app.id}`,
        applicationId: app.id,
        title: `${app.company} — ${app.role}`,
        description: 'Application deadline',
        eventType: 'deadline',
        startsAt,
        endsAt: null,
        allDay: true,
        status: 'confirmed',
        googleEventId: null,
        needsReview: false,
        createdAt: '',
        updatedAt: '',
        applicationStatus: app.status,
      }
    })
}

export function isApplicationDeadline(event: CalendarEvent): boolean {
  return event.id.startsWith('deadline-')
}
