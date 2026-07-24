import assert from 'node:assert/strict'
import test from 'node:test'
import { formatTiming, getTodayActions } from '../src/features/kanban/todayActions.ts'
import type { Application } from '../src/features/applications/types.ts'
import type { CalendarEvent } from '../src/features/calendar/types.ts'

function dateKeyOffset(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isoOffset(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

function makeApplication(overrides: Partial<Application> & { id: string }): Application {
  return {
    company: 'Acme',
    role: 'SWE Intern',
    platform: 'LinkedIn',
    status: 'applied',
    createdAt: new Date().toISOString(),
    ...overrides,
  }
}

test('getTodayActions includes deadline actions for open applications within 7 days', () => {
  const applications = [
    makeApplication({ id: 'a1', deadline: dateKeyOffset(3) }),
  ]
  const actions = getTodayActions(applications, [])
  assert.equal(actions.length, 1)
  assert.equal(actions[0].id, 'deadline-a1')
  assert.equal(actions[0].daysAway, 3)
  assert.equal(actions[0].interview, false)
})

test('getTodayActions excludes deadlines further than 7 days away', () => {
  const applications = [
    makeApplication({ id: 'a1', deadline: dateKeyOffset(8) }),
  ]
  const actions = getTodayActions(applications, [])
  assert.equal(actions.length, 0)
})

test('getTodayActions excludes closed-status applications (offer, rejected, ghosted)', () => {
  const applications = [
    makeApplication({ id: 'a1', status: 'offer', deadline: dateKeyOffset(1) }),
    makeApplication({ id: 'a2', status: 'rejected', deadline: dateKeyOffset(1) }),
    makeApplication({ id: 'a3', status: 'ghosted', deadline: dateKeyOffset(1) }),
    makeApplication({ id: 'a4', status: 'applied', deadline: dateKeyOffset(1) }),
  ]
  const actions = getTodayActions(applications, [])
  assert.equal(actions.length, 1)
  assert.equal(actions[0].id, 'deadline-a4')
})

test('getTodayActions ignores applications with no deadline', () => {
  const applications = [makeApplication({ id: 'a1', deadline: undefined })]
  assert.equal(getTodayActions(applications, []).length, 0)
})

test('getTodayActions includes interview calendar events tied to a known application', () => {
  const applications = [makeApplication({ id: 'a1' })]
  const events: CalendarEvent[] = [
    {
      id: 'e1',
      applicationId: 'a1',
      title: 'Interview: Acme — SWE Intern',
      description: null,
      eventType: 'interview',
      startsAt: isoOffset(2),
      endsAt: null,
      allDay: false,
      status: 'confirmed',
      googleEventId: null,
      needsReview: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ]
  const actions = getTodayActions(applications, events)
  assert.equal(actions.length, 1)
  assert.equal(actions[0].id, 'interview-e1')
  assert.equal(actions[0].interview, true)
  assert.equal(actions[0].daysAway, 2)
})

test('getTodayActions drops interview events whose application no longer exists', () => {
  const events: CalendarEvent[] = [
    {
      id: 'e1',
      applicationId: 'missing-app',
      title: 'Interview',
      description: null,
      eventType: 'interview',
      startsAt: isoOffset(1),
      endsAt: null,
      allDay: false,
      status: 'confirmed',
      googleEventId: null,
      needsReview: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ]
  assert.equal(getTodayActions([], events).length, 0)
})

test('getTodayActions ignores non-interview calendar events', () => {
  const applications = [makeApplication({ id: 'a1' })]
  const events: CalendarEvent[] = [
    {
      id: 'e1',
      applicationId: 'a1',
      title: 'Some manual event',
      description: null,
      eventType: 'manual',
      startsAt: isoOffset(1),
      endsAt: null,
      allDay: false,
      status: 'confirmed',
      googleEventId: null,
      needsReview: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ]
  assert.equal(getTodayActions(applications, events).length, 0)
})

test('getTodayActions sorts combined actions by date ascending', () => {
  const applications = [
    makeApplication({ id: 'a1', deadline: dateKeyOffset(5) }),
    makeApplication({ id: 'a2', deadline: dateKeyOffset(0) }),
    makeApplication({ id: 'a3', deadline: dateKeyOffset(2) }),
  ]
  const actions = getTodayActions(applications, [])
  assert.deepEqual(actions.map((a) => a.id), ['deadline-a2', 'deadline-a3', 'deadline-a1'])
})

test('formatTiming describes overdue, today, tomorrow, and future days', () => {
  assert.equal(formatTiming(-5), '5 days overdue')
  assert.equal(formatTiming(-1), '1 day overdue')
  assert.equal(formatTiming(0), 'Due today')
  assert.equal(formatTiming(1), 'Due tomorrow')
  assert.equal(formatTiming(4), 'Due in 4 days')
})
