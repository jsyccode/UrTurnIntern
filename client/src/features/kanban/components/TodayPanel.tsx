import { AlertTriangle, CalendarClock, ChevronRight } from 'lucide-react'
import type { Application } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'
import { Button } from '@/components/ui/button'
import { formatTiming, getTodayActions } from '../todayActions'

interface Props {
  applications: Application[]
  events: CalendarEvent[]
  onOpenApplication: (application: Application) => void
}

export function TodayPanel({ applications, events, onOpenApplication }: Props) {
  const actions = getTodayActions(applications, events)

  return (
    <div>
      <div className="mb-3">
        <p className="text-xs font-semibold text-app-ink">Today</p>
        <p className="mt-0.5 text-[11px] text-app-faint">
          {actions.length === 0
            ? 'Nothing needs your attention.'
            : `${actions.length} action${actions.length === 1 ? '' : 's'} due this week`}
        </p>
      </div>

      {actions.length === 0 ? (
        <div className="rounded-lg bg-emerald-400/10 px-3 py-2.5 text-xs text-app-success">
          You’re all caught up.
        </div>
      ) : (
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
          {actions.map(({ id, application, daysAway, interview }) => {
            const overdue = daysAway < 0
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onOpenApplication(application)}
                className={`h-auto w-full group flex items-center gap-2.5 rounded-lg border bg-app-panel px-2.5 py-2 text-left transition hover:bg-app-bg ${
                  overdue ? 'border-red-400/30' : 'border-amber-400/30'
                }`}
              >
                {overdue
                  ? <AlertTriangle size={15} className="shrink-0 text-app-danger" />
                  : <CalendarClock size={15} className="shrink-0 text-app-warning" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-app-ink">
                    {application.company} · {application.role}
                  </span>
                  <span className={`block text-[11px] font-medium ${overdue ? 'text-app-danger' : 'text-app-warning'}`}>
                    {interview ? `Interview ${formatTiming(daysAway).toLowerCase()}` : formatTiming(daysAway)}
                  </span>
                </span>
                <ChevronRight size={13} className="shrink-0 text-app-faint transition group-hover:translate-x-0.5" />
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}
