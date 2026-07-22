import type { Application } from '@/features/applications/types'
import type { CalendarEvent } from '@/features/calendar/types'

export type TodayAction = {
  id: string
  application: Application
  date: Date
  daysAway: number
  interview: boolean
}

export function getTodayActions(applications: Application[], events: CalendarEvent[]): TodayAction[] {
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
  return [...deadlineActions, ...interviewActions]
    .filter(({ daysAway }) => daysAway <= 7)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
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

export function formatTiming(daysAway: number) {
  if (daysAway < -1) return `${Math.abs(daysAway)} days overdue`
  if (daysAway === -1) return '1 day overdue'
  if (daysAway === 0) return 'Due today'
  if (daysAway === 1) return 'Due tomorrow'
  return `Due in ${daysAway} days`
}
