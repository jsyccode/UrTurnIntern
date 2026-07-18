import type { ApplicationStatus } from '@/features/applications/types'

// Calendar colours follow the kanban column (application status), not the event
// type — so a date's colour tells you which stage that application is in. Hues
// come from the shared status tokens (see index.css), matching the kanban
// column headers in KanbanColumn.tsx and adapting to light/dark automatically.
export function statusColor(status: ApplicationStatus | null | undefined): string {
  switch (status) {
    case 'wishlist':
      return 'bg-status-wishlist'
    case 'applied':
      return 'bg-status-applied'
    case 'oa':
      return 'bg-status-oa'
    case 'interview':
      return 'bg-status-interview'
    case 'offer':
      return 'bg-status-offer'
    case 'rejected':
      return 'bg-status-rejected'
    default:
      // Events not linked to an application (e.g. a standalone manual event).
      return 'bg-status-ghosted'
  }
}

// Order + labels mirror the kanban columns, for the calendar legend.
export const STATUS_LEGEND: { status: ApplicationStatus; label: string; color: string }[] = [
  { status: 'wishlist', label: 'Wishlist', color: 'bg-status-wishlist' },
  { status: 'applied', label: 'Applied', color: 'bg-status-applied' },
  { status: 'oa', label: 'OA', color: 'bg-status-oa' },
  { status: 'interview', label: 'Interview', color: 'bg-status-interview' },
  { status: 'offer', label: 'Offer', color: 'bg-status-offer' },
  { status: 'rejected', label: 'Rejected', color: 'bg-status-rejected' },
]
