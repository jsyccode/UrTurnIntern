import { useEffect, useState } from 'react'
import { CalendarMonthGrid } from './CalendarMonthGrid'
import { EventDetailsModal } from './EventDetailsModal'
import { GoogleConnect } from './GoogleConnect'
import { useGoogleCalendar } from '../hooks/useGoogleCalendar'
import { useToast } from '@/components/toastContext'
import type { CalendarDisplayEvent, CalendarEvent } from '../types'
import type { Application } from '@/features/applications/types'
import { STATUS_LEGEND, statusColor } from '../eventColors'
import {
  MONTH_NAMES,
  addMonths,
  eventDateKey,
  formatDateLong,
  formatTime,
  startOfMonth,
  toDateKey,
} from '../dateUtils'

interface Props {
  accessToken: string
  applications?: Application[]
  events: CalendarEvent[]
  loading: boolean
  error: string | null
  onRemoveEvent: (id: string) => Promise<void>
  onRefreshEvents: () => Promise<CalendarEvent[]>
  // Clear an interview's needs-review flag (set by the connect-time conflict
  // sweep) once the user has dealt with it.
  onResolveReview: (id: string) => Promise<void>
  // Reports whether a conflict check will actually consult Google (connected and
  // token healthy), so the board's schedule pop-ups can show a live hint.
  onGoogleConnectedChange?: (willCheck: boolean) => void
}

// Embeddable calendar for the board's left sidebar. Items are coloured by their
// application's kanban status (see STATUS_LEGEND). Application deadlines and
// scheduled interviews are managed from the board and displayed here.
export function CalendarPanel({
  accessToken,
  applications = [],
  events,
  loading,
  error,
  onRemoveEvent,
  onRefreshEvents,
  onResolveReview,
  onGoogleConnectedChange,
}: Props) {
  const { showToast } = useToast()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey(new Date()))
  const [detailsEvent, setDetailsEvent] = useState<CalendarDisplayEvent | null>(null)
  const [resolvingId, setResolvingId] = useState<string | null>(null)

  // Google Calendar connection + automatic deadline sync.
  const {
    status: googleStatus,
    error: googleError,
    connect: googleConnect,
    disconnect: googleDisconnect,
    sync: googleSync,
  } = useGoogleCalendar(accessToken)
  const googleConnected = googleStatus?.connected ?? false
  // A conflict check only consults Google when connected AND the token is healthy.
  const googleWillCheck = googleConnected && !(googleStatus?.expired ?? false)
  useEffect(() => {
    onGoogleConnectedChange?.(googleWillCheck)
  }, [googleWillCheck, onGoogleConnectedChange])
  // Stable signature of (application, deadline) pairs — changes when a deadline
  // is added, edited, or removed, which is exactly when we want to re-sync.
  const deadlineSignature = applications
    .filter((a) => a.deadline)
    .map((a) => `${a.id}:${a.deadline}`)
    .sort()
    .join('|')
  // Confirmed interviews push to Google too; this signature changes when one is
  // added, rescheduled, or flipped to/from confirmed, which is when to re-sync.
  const interviewSignature = events
    .filter((e) => e.eventType === 'interview' && e.status === 'confirmed')
    .map((e) => `${e.id}:${e.startsAt}:${e.endsAt ?? ''}`)
    .sort()
    .join('|')
  useEffect(() => {
    if (googleConnected) void googleSync()
  }, [googleConnected, deadlineSignature, interviewSignature, googleSync])

  // Deadlines are materialised into calendar_events by a DB trigger, so when a
  // deadline is added/edited/removed on the board, re-pull events to show it
  // (the in-app calendar now reads deadlines from the events table, not the
  // applications prop).
  useEffect(() => {
    void onRefreshEvents()
  }, [deadlineSignature, onRefreshEvents])

  // Show a one-off toast after the Google OAuth redirect, then strip the
  // `?google=…` param from the URL so it doesn't linger.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const g = params.get('google')
    if (!g) return
    const messages: Record<string, string> = {
      connected: 'Google Calendar connected',
      denied: 'Google connection was cancelled.',
      expired: 'That connection link expired — please try again.',
      norefresh:
        "Couldn't get permission. Remove the app's access in your Google account, then reconnect.",
      error: "Couldn't connect to Google — please try again.",
    }
    const text = messages[g]
    if (text) showToast(text, g === 'connected' ? 'success' : 'error')
    params.delete('google')
    const qs = params.toString()
    window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''))
  }, [showToast])

  // Surface a Google status-load failure (e.g. the backend is unreachable).
  useEffect(() => {
    if (googleError) showToast(googleError, 'error')
  }, [googleError, showToast])

  // Attach each event's application status (for colour). Events linked to an
  // application (deadlines included) look it up via their applicationId.
  const appById = new Map(applications.map((application) => [application.id, application]))
  const displayEvents: CalendarDisplayEvent[] = events.map((event) => {
    const application = event.applicationId ? appById.get(event.applicationId) : undefined
    return {
      ...event,
      title:
        event.eventType === 'deadline' && application?.status === 'oa'
          ? `OA deadline: ${application.company} — ${application.role}`
          : event.title,
      applicationStatus: application?.status ?? null,
    }
  })
  const dayEvents = displayEvents.filter((e) => eventDateKey(e) === selectedDate)

  // Interviews the connect-time sweep flagged as clashing with Google.
  const reviewEvents = events.filter((e) => e.needsReview)

  async function resolveReview(id: string) {
    setResolvingId(id)
    try {
      await onResolveReview(id)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update review', 'error')
    } finally {
      setResolvingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <span className="text-sm font-semibold">Calendar</span>

      {/* Month grid */}
      <div className="bg-card border border-border rounded-2xl p-3">
        <div className="flex items-center justify-between mb-2">
          <button
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="px-2 py-0.5 rounded-lg hover:bg-accent text-muted-foreground"
            aria-label="Previous month"
          >
            ‹
          </button>
          <h2 className="text-xs font-semibold">
            {MONTH_NAMES[month.getMonth()]} {month.getFullYear()}
          </h2>
          <button
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="px-2 py-0.5 rounded-lg hover:bg-accent text-muted-foreground"
            aria-label="Next month"
          >
            ›
          </button>
        </div>
        <CalendarMonthGrid
          month={month}
          events={displayEvents}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
        />
      </div>

      {/* Selected day's events */}
      <div className="bg-card border border-border rounded-2xl p-3">
        <h3 className="text-xs font-semibold mb-0.5">{formatDateLong(selectedDate)}</h3>
        <p className="text-[11px] text-muted-foreground/70 mb-2">
          {dayEvents.length === 0
            ? 'No events'
            : `${dayEvents.length} event${dayEvents.length > 1 ? 's' : ''}`}
        </p>
        {loading && <p className="text-[11px] text-muted-foreground/70">Loading…</p>}
        {error && <p className="text-[11px] text-destructive">{error}</p>}
        <div className="space-y-1.5">
          {dayEvents.map((e) => (
            <button
              key={e.id}
              onClick={() => setDetailsEvent(e)}
              className="w-full text-left rounded-xl border border-border hover:border-primary/40 hover:bg-primary/5 px-2.5 py-1.5 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${statusColor(e.applicationStatus)}`} />
                <span className="text-xs font-medium text-foreground truncate">{e.title}</span>
              </div>
              <p className="text-[11px] text-muted-foreground/70 mt-0.5 ml-4 capitalize">
                {e.allDay ? 'All day' : formatTime(e.startsAt)} · {e.eventType}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Legend — colours match the kanban columns */}
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-1">
        {STATUS_LEGEND.map((s) => (
          <span key={s.status} className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <span className={`h-2 w-2 rounded-full ${s.color}`} />
            {s.label}
          </span>
        ))}
      </div>

      {/* Google Calendar connect (Phase 2) — hidden until configured server-side */}
      <GoogleConnect
        status={googleStatus}
        onConnect={googleConnect}
        onDisconnect={googleDisconnect}
      />

      {/* Interviews flagged at connect time as clashing with the user's Google
          calendar. Resolve by rescheduling from the board, or dismiss to keep. */}
      {reviewEvents.length > 0 && (
        <div className="rounded-2xl border border-status-oa-badge bg-status-oa-soft p-3">
          <p className="text-xs font-semibold text-status-oa">
            {reviewEvents.length} interview{reviewEvents.length > 1 ? 's' : ''} may clash with
            your Google calendar
          </p>
          <ul className="mt-2 space-y-1.5">
            {reviewEvents.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">{e.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(e.startsAt).toLocaleString('en-SG', {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <button
                  onClick={() => void resolveReview(e.id)}
                  disabled={resolvingId === e.id}
                  className="shrink-0 text-[11px] font-medium text-status-oa hover:opacity-80 disabled:opacity-50"
                >
                  {resolvingId === e.id ? '…' : 'Dismiss'}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-status-oa/80">
            Reschedule from the board, or dismiss to keep as-is.
          </p>
        </div>
      )}

      {detailsEvent && (
        <EventDetailsModal
          event={detailsEvent}
          onClose={() => setDetailsEvent(null)}
          // Deadline events are read-only here (edit them from the application
          // card; a DB trigger keeps them in sync), so no delete action.
          onDelete={
            detailsEvent.eventType === 'deadline'
              ? undefined
              : async () => {
                  await onRemoveEvent(detailsEvent.id)
                  setDetailsEvent(null)
                }
          }
        />
      )}
    </div>
  )
}
