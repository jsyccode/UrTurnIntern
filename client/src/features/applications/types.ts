import type { DocumentKind } from './documentTypes'

export type ApplicationStatus =
  | 'wishlist'
  | 'applied'
  | 'oa'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'ghosted'

// Single source of truth for the board's human-readable column names, reused
// anywhere a status needs to be shown as a label outside the kanban board
// itself (e.g. the notifications feature's "Move {company} to {label}?"
// suggestion copy). Kept alongside the status type so both surfaces read from
// the same map instead of drifting apart.
export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  oa: 'OA',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
}

export type Platform =
  | 'LinkedIn'
  | 'JobStreet'
  | 'MyCareersFuture'
  | 'Company Portal'
  | 'Indeed'
  | 'Other'

// The resume submitted for an application, from whichever source is active:
// a live reference to a resume library entry, or an uploaded file tagged
// kind = "resume". At most one is active per application.
export type ApplicationResumeSummary =
  | { source: 'library'; id: string; title: string }
  | { source: 'upload'; id: string; fileName: string }

export type ApplicationDocumentSummary = {
  id: string
  fileName: string
  kind: DocumentKind
}

export interface Application {
  id: string
  company: string
  role: string
  platform: Platform
  status: ApplicationStatus
  deadline?: string
  url?: string
  resumeVersion?: string
  roleCategory?: string
  industry?: string
  analyticsConfidence?: number
  analyticsReason?: string
  location?: string
  jobDescription?: string
  notes?: string
  createdAt: string
  documentCount?: number
  resume?: ApplicationResumeSummary | null
  otherDocuments?: ApplicationDocumentSummary[]
}

export interface ApplicationStatusHistoryEntry {
  id: string
  status: ApplicationStatus
  movedAt: string
  fromStatus: ApplicationStatus | null
}
