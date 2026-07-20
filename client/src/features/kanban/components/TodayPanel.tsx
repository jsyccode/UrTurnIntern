import { AlertTriangle, CalendarClock, ChevronDown, ChevronRight, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import type { Application } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { Button } from '@/components/ui/button'

interface Props {
  applications: Application[]
  events: CalendarEvent[]
  onOpenApplication: (application: Application) => void
}

export function TodayPanel({ applications, events, onOpenApplication }: Props) {
  const [expanded, setExpanded] = useState(false)
  const today = startOfDay(new Date())
  const deadlineActions = applications
    .filter((application) => application.deadline && !isClosedStatus(application.status))
    .map((application) => {
      const deadline = parseDateOnly(application.deadline!)
      const daysAway = Math.round((deadline.getTime() - today.getTime()) / 86_400_000)
      return { id: `deadline-${application.id}`, application, date: deadline, daysAway, interview: false }
    })
  const applicationsById = new Map(applications.map((application) => [application.id, application]))
  const interviewActions = events
    .filter((event) => event.eventType === 'interview' && event.applicationId)
    .flatMap((event) => {
      const application = applicationsById.get(event.applicationId!)
      if (!application) return []
      const date = startOfDay(new Date(event.startsAt))
      const daysAway = Math.round((date.getTime() - today.getTime()) / 86_400_000)
      return [{ id: `interview-${event.id}`, application, date, daysAway, interview: true }]
    })
  const actions = [...deadlineActions, ...interviewActions]
    .filter(({ daysAway }) => daysAway <= 7)
    .sort((a, b) => a.date.getTime() - b.date.getTime())

  const visibleActions = expanded ? actions.slice(0, 6) : actions.slice(0, 1)

  return (
    <section className="overflow-hidden rounded-2xl border border-app-border bg-app-panel shadow-[0_10px_35px_-28px_rgba(15,23,42,0.5)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-app-deep text-white">
            <CalendarClock size={16} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-app-ink">Today</h2>
            <p className="text-xs text-app-muted">
              {actions.length === 0
                ? 'Nothing needs your attention.'
                : `${actions.length} action${actions.length === 1 ? '' : 's'} due this week`}
            </p>
          </div>
        </div>
        {actions.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setExpanded((current) => !current)}
            className="h-auto w-auto mr-3 flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-app-muted transition hover:bg-app-soft hover:text-app-ink"
          >
            {expanded ? 'Show less' : `Show ${actions.length - 1} more`}
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </Button>
        )}
      </div>

      {actions.length === 0 ? (
        <div className="border-t border-app-border bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-300">
          You’re all caught up.
        </div>
      ) : (
        <div className={`grid gap-2 border-t border-app-border bg-app-bg/60 p-3 ${expanded ? 'md:grid-cols-2 xl:grid-cols-3' : ''}`}>
          {visibleActions.map(({ id, application, daysAway, interview }) => {
            const overdue = daysAway < 0
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onOpenApplication(application)}
                className={`h-auto w-full group flex items-center gap-3 rounded-xl border bg-app-panel px-3 py-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                  overdue
                    ? 'border-red-200'
                    : 'border-amber-200'
                }`}
              >
                {overdue
                  ? <AlertTriangle size={16} className="shrink-0 text-red-600" />
                  : <CalendarClock size={16} className="shrink-0 text-amber-600" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-app-ink">
                    {application.company} · {application.role}
                  </span>
                  <span className={`block text-[11px] ${overdue ? 'text-red-600' : 'text-amber-300'}`}>
                    {interview ? `Interview ${formatTiming(daysAway).toLowerCase()}` : formatTiming(daysAway)}
                  </span>
                </span>
                <ChevronRight size={14} className="shrink-0 text-app-faint transition group-hover:translate-x-0.5" />
              </Button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function parseDateOnly(dateKey: string) {
  const [year, month, day] = dateKey.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

function isClosedStatus(status: Application['status']) {
  return status === 'offer' || status === 'rejected' || status === 'ghosted'
}

function formatTiming(daysAway: number) {
  if (daysAway < -1) return `${Math.abs(daysAway)} days overdue`
  if (daysAway === -1) return '1 day overdue'
  if (daysAway === 0) return 'Due today'
  if (daysAway === 1) return 'Due tomorrow'
  return `Due in ${daysAway} days`
}
