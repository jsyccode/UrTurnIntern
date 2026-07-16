export type EmailNotificationKind =
  | 'acceptance'
  | 'interview'
  | 'oa'
  | 'rejection'
  | 'recruiter_reply'
  | 'other'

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
  receivedAt: string | null
  readAt: string | null
  createdAt: string
}

export type GoogleMailStatus = {
  configured: boolean
  connected: boolean
  expired: boolean
  emailAddress: string | null
}

export type EmailScanResult = {
  scanned: number
  created: number
  skipped: number
}
