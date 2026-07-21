import type { ApplicationStatus } from '@/features/applications/types'

// Calendar colours follow the kanban column (application status), not the event
// type — so a date's colour tells you which stage that application is in. Hues
// match the kanban column headers in KanbanColumn.tsx.
export function statusColor(status: ApplicationStatus | null | undefined): string {
  switch (status) {
    case 'wishlist':
      return 'bg-amber-500'
    case 'applied':
      return 'bg-blue-500'
    case 'oa':
      return 'bg-orange-500'
    case 'interview':
      return 'bg-cyan-500'
    case 'offer':
      return 'bg-green-500'
    case 'rejected':
      return 'bg-red-500'
    default:
      // Events not linked to an application (e.g. a standalone manual event).
      return 'bg-gray-400'
  }
}

// Order + labels mirror the kanban columns, for the calendar legend.
export const STATUS_LEGEND: { status: ApplicationStatus; label: string; color: string }[] = [
  { status: 'wishlist', label: 'Wishlist', color: 'bg-amber-500' },
  { status: 'applied', label: 'Applied', color: 'bg-blue-500' },
  { status: 'oa', label: 'OA', color: 'bg-orange-500' },
  { status: 'interview', label: 'Interview', color: 'bg-cyan-500' },
  { status: 'offer', label: 'Offer', color: 'bg-green-500' },
  { status: 'rejected', label: 'Rejected', color: 'bg-red-500' },
]
