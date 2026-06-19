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
}: Props) {
  const { showToast } = useToast()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey(new Date()))
  const [detailsEvent, setDetailsEvent] = useState<CalendarDisplayEvent | null>(null)

  // Google Calendar connection + automatic deadline sync.
  const {
    status: googleStatus,
    error: googleError,
    connect: googleConnect,
    disconnect: googleDisconnect,
    sync: googleSync,
  } = useGoogleCalendar(accessToken)
  const googleConnected = googleStatus?.connected ?? false
  // Stable signature of (application, deadline) pairs — changes when a deadline
  // is added, edited, or removed, which is exactly when we want to re-sync.
  const deadlineSignature = applications
    .filter((a) => a.deadline)
    .map((a) => `${a.id}:${a.deadline}`)
    .sort()
    .join('|')
  useEffect(() => {
    if (googleConnected) void googleSync()
  }, [googleConnected, deadlineSignature, googleSync])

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
  const upcomingEvents = displayEvents
    .filter((event) => eventDateKey(event) >= toDateKey(new Date()))
    .slice(0, 5)

  return (
    <div className="flex flex-col gap-3">
      <div>
        <span className="text-sm font-semibold">Calendar</span>
        <p className="text-[11px] text-gray-400">Your next deadlines at a glance.</p>
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-gray-800">Upcoming</h3>
          <span className="text-[10px] text-gray-400">{upcomingEvents.length} shown</span>
        </div>
        {upcomingEvents.length === 0 ? (
          <p className="rounded-lg bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-700">
            No upcoming deadlines.
          </p>
        ) : (
          <div className="space-y-1.5">
            {upcomingEvents.map((event) => (
              <button
                key={event.id}
                type="button"
                onClick={() => {
                  setSelectedDate(eventDateKey(event))
                  setDetailsEvent(event)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-gray-50"
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${statusColor(event.applicationStatus)}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-medium text-gray-700">{event.title}</span>
                  <span className="text-[10px] text-gray-400">{formatDateLong(eventDateKey(event))}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Month grid */}
      <div className="bg-white border border-gray-100 rounded-2xl p-3">
        <div className="flex items-center justify-between mb-2">
          <button
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="px-2 py-0.5 rounded-lg hover:bg-gray-100 text-gray-600"
            aria-label="Previous month"
          >
            ‹
          </button>
          <h2 className="text-xs font-semibold">
            {MONTH_NAMES[month.getMonth()]} {month.getFullYear()}
          </h2>
          <button
            onClick={() => setMonth((m) => addMonths(m, 1))}
            className="px-2 py-0.5 rounded-lg hover:bg-gray-100 text-gray-600"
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
      <div className="bg-white border border-gray-100 rounded-2xl p-3">
        <h3 className="text-xs font-semibold mb-0.5">{formatDateLong(selectedDate)}</h3>
        <p className="text-[11px] text-gray-400 mb-2">
          {dayEvents.length === 0
            ? 'No events'
            : `${dayEvents.length} event${dayEvents.length > 1 ? 's' : ''}`}
        </p>
        {loading && <p className="text-[11px] text-gray-400">Loading…</p>}
        {error && <p className="text-[11px] text-red-600">{error}</p>}
        <div className="space-y-1.5">
          {dayEvents.map((e) => (
            <button
              key={e.id}
              onClick={() => setDetailsEvent(e)}
              className="w-full text-left rounded-xl border border-gray-100 hover:border-emerald-200 hover:bg-emerald-50/40 px-2.5 py-1.5 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${statusColor(e.applicationStatus)}`} />
                <span className="text-xs font-medium text-gray-800 truncate">{e.title}</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-0.5 ml-4 capitalize">
                {e.allDay ? 'All day' : formatTime(e.startsAt)} · {e.eventType}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Legend — colours match the kanban columns */}
      <div className="flex flex-wrap gap-x-3 gap-y-1 px-1">
        {STATUS_LEGEND.map((s) => (
          <span key={s.status} className="flex items-center gap-1 text-[11px] text-gray-500">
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
