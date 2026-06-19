import { AlertTriangle, CalendarClock, ChevronRight } from 'lucide-react'
import type { Application } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'

interface Props {
  applications: Application[]
  events: CalendarEvent[]
  onOpenApplication: (application: Application) => void
}

export function TodayPanel({ applications, events, onOpenApplication }: Props) {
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

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Today</h2>
          <p className="text-xs text-slate-500">Deadlines and follow-ups that need attention.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
          {actions.length}
        </span>
      </div>

      {actions.length === 0 ? (
        <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-700">
          You’re all caught up. No deadlines in the next seven days.
        </div>
      ) : (
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {actions.slice(0, 6).map(({ id, application, daysAway, interview }) => {
            const overdue = daysAway < 0
            return (
              <button
                key={id}
                type="button"
                onClick={() => onOpenApplication(application)}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                  overdue
                    ? 'border-red-200 bg-red-50 hover:bg-red-100/70'
                    : 'border-amber-200 bg-amber-50 hover:bg-amber-100/70'
                }`}
              >
                {overdue
                  ? <AlertTriangle size={16} className="shrink-0 text-red-600" />
                  : <CalendarClock size={16} className="shrink-0 text-amber-600" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-slate-800">
                    {application.company} · {application.role}
                  </span>
                  <span className={`block text-[11px] ${overdue ? 'text-red-600' : 'text-amber-700'}`}>
                    {interview ? `Interview ${formatTiming(daysAway).toLowerCase()}` : formatTiming(daysAway)}
                  </span>
                </span>
                <ChevronRight size={14} className="shrink-0 text-slate-400" />
              </button>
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
