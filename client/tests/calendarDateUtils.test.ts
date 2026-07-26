import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addMonths,
  eventDateKey,
  formatDateLong,
  formatTime,
  startOfMonth,
  toDateKey,
} from '../src/features/calendar/dateUtils.ts'
import { STATUS_LEGEND, statusColor } from '../src/features/calendar/eventColors.ts'
import type { CalendarEvent } from '../src/features/calendar/types.ts'

function event(startsAt: string): CalendarEvent {
  return {
    id: 'evt-1',
    applicationId: null,
    title: 'Test event',
    description: null,
    eventType: 'manual',
    startsAt,
    endsAt: null,
    allDay: false,
    status: 'confirmed',
    googleEventId: null,
    needsReview: false,
    createdAt: startsAt,
    updatedAt: startsAt,
  }
}

test('toDateKey pads single-digit month and day in local time', () => {
  assert.equal(toDateKey(new Date(2026, 5, 19)), '2026-06-19')
  assert.equal(toDateKey(new Date(2026, 0, 5)), '2026-01-05')
})

test('toDateKey uses the local calendar day, not the UTC one', () => {
  // 11:30pm local time on the 19th should still key to the 19th, regardless of
  // how that instant serialises in UTC.
  const late = new Date(2026, 5, 19, 23, 30)
  assert.equal(toDateKey(late), '2026-06-19')
})

test('eventDateKey derives its key from the event startsAt timestamp', () => {
  // Build the ISO string from a local Date so the round-trip lands on the same
  // local calendar day regardless of the machine's timezone.
  const startsAt = new Date(2026, 2, 3, 8, 15).toISOString()
  assert.equal(eventDateKey(event(startsAt)), '2026-03-03')
})

test('startOfMonth resets to day 1 and keeps the year/month', () => {
  const first = startOfMonth(new Date(2026, 5, 19))
  assert.equal(first.getFullYear(), 2026)
  assert.equal(first.getMonth(), 5)
  assert.equal(first.getDate(), 1)
})

test('addMonths advances (and can roll back) the month, landing on day 1', () => {
  const forward = addMonths(new Date(2026, 5, 1), 2)
  assert.equal(forward.getFullYear(), 2026)
  assert.equal(forward.getMonth(), 7)

  const backward = addMonths(new Date(2026, 5, 1), -1)
  assert.equal(backward.getMonth(), 4)

  // Crossing a year boundary rolls the year over too.
  const acrossYear = addMonths(new Date(2026, 11, 1), 2)
  assert.equal(acrossYear.getFullYear(), 2027)
  assert.equal(acrossYear.getMonth(), 1)
})

test('formatDateLong renders a dateKey as a full local weekday/date string', () => {
  // 19 June 2026 is a Friday.
  assert.equal(formatDateLong('2026-06-19'), 'Friday, June 19, 2026')
})

test('formatTime renders an ISO timestamp as a local hour:minute clock time', () => {
  const morning = new Date(2026, 5, 19, 9, 0).toISOString()
  const afternoon = new Date(2026, 5, 19, 14, 5).toISOString()
  assert.equal(formatTime(morning), '9:00 AM')
  assert.equal(formatTime(afternoon), '2:05 PM')
})

test('statusColor maps every kanban status to its dot colour, with a neutral fallback', () => {
  assert.equal(statusColor('wishlist'), 'bg-amber-500')
  assert.equal(statusColor('applied'), 'bg-blue-500')
  assert.equal(statusColor('oa'), 'bg-orange-500')
  assert.equal(statusColor('interview'), 'bg-cyan-500')
  assert.equal(statusColor('offer'), 'bg-green-500')
  assert.equal(statusColor('rejected'), 'bg-red-500')
  // Standalone events with no linked application (or an unrecognised status).
  assert.equal(statusColor(null), 'bg-gray-400')
  assert.equal(statusColor(undefined), 'bg-gray-400')
})

test('STATUS_LEGEND colours stay in sync with statusColor for every entry', () => {
  assert.equal(STATUS_LEGEND.length, 6)
  for (const entry of STATUS_LEGEND) {
    assert.equal(entry.color, statusColor(entry.status))
  }
})
