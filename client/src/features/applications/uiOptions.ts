import type { ApplicationStatus, Platform } from './types'

export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  'wishlist',
  'applied',
  'oa',
  'interview',
  'offer',
  'rejected',
  'ghosted',
]

export const APPLICATION_PLATFORMS: Platform[] = [
  'LinkedIn',
  'JobStreet',
  'MyCareersFuture',
  'Company Portal',
  'Indeed',
  'Other',
]

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  oa: 'OA',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
}

export function formatApplicationStatus(status: ApplicationStatus) {
  return APPLICATION_STATUS_LABELS[status]
}
