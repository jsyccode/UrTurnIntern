export type EmailNotificationKind =
  | "acceptance"
  | "interview"
  | "oa"
  | "rejection"
  | "recruiter_reply"
  | "other";

// Status a suggestion proposes moving the matched application to. A subset of
// `ApplicationStatus` — only outcomes a classified email kind can imply (see
// `kindToSuggestedStatus` in applicationMatcher.ts).
export type SuggestedStatus = "oa" | "interview" | "offer" | "rejected";

export type SuggestionResolution = "accepted" | "dismissed";

export type EmailNotificationRow = {
  id: string;
  user_id: string;
  gmail_message_id: string;
  gmail_thread_id: string;
  gmail_history_id: string | null;
  gmail_link: string;
  sender: string | null;
  subject: string;
  snippet: string | null;
  kind: EmailNotificationKind;
  company: string | null;
  role: string | null;
  confidence: number;
  reason: string | null;
  tldr: string | null;
  application_id: string | null;
  suggested_status: SuggestedStatus | null;
  suggestion_resolution: SuggestionResolution | null;
  received_at: string | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailNotificationDto = {
  id: string;
  gmailMessageId: string;
  gmailThreadId: string;
  gmailLink: string;
  sender: string | null;
  subject: string;
  snippet: string | null;
  kind: EmailNotificationKind;
  company: string | null;
  role: string | null;
  confidence: number;
  reason: string | null;
  tldr: string | null;
  applicationId: string | null;
  suggestedStatus: SuggestedStatus | null;
  suggestionResolution: SuggestionResolution | null;
  receivedAt: string | null;
  readAt: string | null;
  createdAt: string;
};

export type EmailScanResult = {
  scanned: number;
  created: number;
  skipped: number;
};
