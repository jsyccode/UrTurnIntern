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
}

export interface ApplicationStatusHistoryEntry {
  id: string
  status: ApplicationStatus
  movedAt: string
  fromStatus: ApplicationStatus | null
}
