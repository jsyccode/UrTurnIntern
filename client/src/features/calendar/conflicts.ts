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
