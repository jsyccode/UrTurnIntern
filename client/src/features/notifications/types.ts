export type EmailNotificationKind =
  | 'acceptance'
  | 'interview'
  | 'oa'
  | 'rejection'
  | 'recruiter_reply'
  | 'other'

// Status a suggestion proposes moving the matched application to — a subset
// of ApplicationStatus (only outcomes a classified email kind can imply).
export type SuggestedStatus = 'oa' | 'interview' | 'offer' | 'rejected'

export type SuggestionResolution = 'accepted' | 'dismissed'

export type EmailNotification = {
  id: string
  gmailMessageId: string
  gmailThreadId: string
  gmailLink: string
  sender: string | null
  subject: string
  snippet: string | null
  kind: EmailNotificationKind
  company: string | null
  role: string | null
  confidence: number
  reason: string | null
  tldr: string | null
  applicationId: string | null
  suggestedStatus: SuggestedStatus | null
  suggestionResolution: SuggestionResolution | null
  receivedAt: string | null
  readAt: string | null
  createdAt: string
}

export type GoogleMailStatus = {
  configured: boolean
  connected: boolean
  expired: boolean
  // True when the last check couldn't get a clear answer from Google (e.g. a
  // transient error) — distinct from "expired" (confirmed revoked). Lets the
  // UI say "couldn't verify" instead of a false-confident "connected".
  unknown: boolean
  emailAddress: string | null
}

export type EmailScanResult = {
  scanned: number
  created: number
  skipped: number
}
