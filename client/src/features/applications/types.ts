import type { DocumentKind } from './documentTypes'

export type ApplicationStatus =
  | 'wishlist'
  | 'applied'
  | 'oa'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'ghosted'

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
  roleCategory?: string
  industry?: string
  jobDescription?: string
  notes?: string
  createdAt: string
  documentCount?: number
  resume?: ApplicationResumeSummary | null
  otherDocuments?: ApplicationDocumentSummary[]
}
