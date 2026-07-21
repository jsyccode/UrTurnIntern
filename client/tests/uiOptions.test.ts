import assert from 'node:assert/strict'
import test from 'node:test'
import {
  APPLICATION_PLATFORMS,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_ORDER,
  formatApplicationStatus,
} from '../src/features/applications/uiOptions.ts'

test('status labels and formatting are shared consistently', () => {
  assert.equal(APPLICATION_STATUS_LABELS.oa, 'OA')
  assert.equal(formatApplicationStatus('oa'), 'OA')
  assert.equal(formatApplicationStatus('ghosted'), 'Ghosted')
})

test('shared platform and status options stay explicit and reusable', () => {
  assert.deepEqual(APPLICATION_STATUS_ORDER, [
    'wishlist',
    'applied',
    'oa',
    'interview',
    'offer',
    'rejected',
    'ghosted',
  ])
  assert.deepEqual(APPLICATION_PLATFORMS, [
    'LinkedIn',
    'JobStreet',
    'MyCareersFuture',
    'Company Portal',
    'Indeed',
    'Other',
  ])
})
