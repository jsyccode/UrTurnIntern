import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatLocalDate,
  getAutomaticDeadline,
  hasAutomaticDeadline,
  isLocalDateBefore,
  parseLocalDate,
} from '../src/features/applications/deadlineUtils.ts'

test('wishlist deadline is seven local calendar days later', () => {
  const from = new Date(2026, 0, 28, 23, 30)
  assert.equal(getAutomaticDeadline('wishlist', from), '2026-02-04')
})

test('applied deadline is twenty-one local calendar days later', () => {
  const from = new Date(2026, 5, 19, 8, 0)
  assert.equal(getAutomaticDeadline('applied', from), '2026-07-10')
})

test('statuses without automatic deadlines return undefined', () => {
  assert.equal(getAutomaticDeadline('oa', new Date(2026, 5, 19)), undefined)
})

test('date-only values are parsed in local time', () => {
  const date = parseLocalDate('2026-06-19')
  assert.equal(date.getFullYear(), 2026)
  assert.equal(date.getMonth(), 5)
  assert.equal(date.getDate(), 19)
  assert.equal(formatLocalDate('2026-06-19'), '19 Jun 2026')
})

test('overdue comparison ignores the current time of day', () => {
  const comparison = new Date(2026, 5, 19, 23, 59)
  assert.equal(isLocalDateBefore('2026-06-18', comparison), true)
  assert.equal(isLocalDateBefore('2026-06-19', comparison), false)
})

test('only wishlist and applied statuses have an automatic deadline', () => {
  assert.equal(hasAutomaticDeadline('wishlist'), true)
  assert.equal(hasAutomaticDeadline('applied'), true)
  assert.equal(hasAutomaticDeadline('oa'), false)
  assert.equal(hasAutomaticDeadline('interview'), false)
  assert.equal(hasAutomaticDeadline('offer'), false)
  assert.equal(hasAutomaticDeadline('rejected'), false)
  assert.equal(hasAutomaticDeadline('ghosted'), false)
})
