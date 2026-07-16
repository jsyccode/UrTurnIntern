export type EmailNotificationKind =
  | "acceptance"
  | "interview"
  | "oa"
  | "rejection"
  | "recruiter_reply"
  | "other";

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
  receivedAt: string | null;
  readAt: string | null;
  createdAt: string;
};

export type EmailScanResult = {
  scanned: number;
  created: number;
  skipped: number;
};
