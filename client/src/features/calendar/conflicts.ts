import { api } from '@/lib/api'

// Client helper for interview conflict detection (backend does the real work via
// the user's events + Google FreeBusy). Kept separate from `useGoogleCalendar`
// so the board can call it directly without owning the Google connection state.

export type Conflict = {
  source: 'app' | 'google'
  title: string
  start: string
  end: string
}

export type ConflictCheck = {
  conflicts: Conflict[]
  // False when Google wasn't reached (not connected / token expired), so the UI
  // can say it only checked the in-app calendar.
  googleChecked: boolean
}

export async function checkInterviewConflicts(
  accessToken: string,
  payload: { startsAt: string; endsAt?: string | null; excludeEventId?: string | null }
): Promise<ConflictCheck> {
  return api<ConflictCheck>('/api/google-calendar/check-conflicts', {
    method: 'POST',
    accessToken,
    body: payload,
  })
}

// Toast text after an interview's conflict check, so the user can tell whether
// FreeBusy actually consulted their Google calendar (not just in-app events).
// Shared by KanbanBoard's drag-to-Interview flow and the notifications
// suggestion-accept flow (both use InterviewMovePrompt).
export function freeBusyNotice(googleChecked: boolean): { message: string; type: 'success' | 'info' } {
  return googleChecked
    ? { message: 'No conflicts — checked your Google calendar ✓', type: 'success' }
    : { message: 'No conflicts — Google not connected, checked in-app events only', type: 'info' }
}

// Format a conflicting busy block for display, e.g. "3 Jul, 2:00 pm – 3:00 pm".
export function formatConflictRange(startIso: string, endIso: string): string {
  const start = new Date(startIso)
  const timeOpts = { hour: 'numeric', minute: '2-digit' } as const
  const day = start.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })
  const from = start.toLocaleTimeString('en-SG', timeOpts)
  const to = new Date(endIso).toLocaleTimeString('en-SG', timeOpts)
  return `${day}, ${from} – ${to}`
}
