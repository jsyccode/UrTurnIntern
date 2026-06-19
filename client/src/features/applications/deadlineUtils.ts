import type { ApplicationStatus } from './types'

const AUTO_DEADLINE_DAYS: Partial<Record<ApplicationStatus, number>> = {
  wishlist: 7,
  applied: 21,
}

export function getAutomaticDeadline(status: ApplicationStatus, from = new Date()) {
  const days = AUTO_DEADLINE_DAYS[status]
  if (!days) return undefined

  const deadline = new Date(from)
  deadline.setDate(deadline.getDate() + days)
  return toLocalDateKey(deadline)
}

export function hasAutomaticDeadline(status: ApplicationStatus) {
  return status in AUTO_DEADLINE_DAYS
}

export function parseLocalDate(dateKey: string) {
  const [year, month, day] = dateKey.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function formatLocalDate(dateKey: string) {
  return parseLocalDate(dateKey).toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function isLocalDateBefore(dateKey: string, comparison = new Date()) {
  const date = parseLocalDate(dateKey)
  const comparisonDate = new Date(
    comparison.getFullYear(),
    comparison.getMonth(),
    comparison.getDate()
  )
  return date < comparisonDate
}

function toLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
