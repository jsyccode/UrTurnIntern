import type { DocumentKind } from "../documents/documentTypes.js";

export type ApplicationStatus =
  | "wishlist"
  | "applied"
  | "oa"
  | "interview"
  | "offer"
  | "rejected"
  | "ghosted";

export type ApplicationRow = {
  id: string;
  user_id: string;
  company: string;
  role: string;
  platform: string | null;
  url: string | null;
  status: ApplicationStatus;
  job_description: string | null;
  deadline: string | null;
  resume_id: string | null;
  created_at: string;
  updated_at: string;
};

// The resume submitted for an application, from whichever source is active:
// a live reference to a résumé library entry, or an uploaded file tagged
// kind = "resume". At most one of these is active per application — the
// service layer demotes the other side whenever one is set.
export type ApplicationResumeSummary =
  | { source: "library"; id: string; title: string }
  | { source: "upload"; id: string; fileName: string };

export type ApplicationDocumentSummary = {
  id: string;
  fileName: string;
  kind: DocumentKind;
};

export type ActivityEventRow = {
  id: string;
  user_id: string;
  application_id: string | null;
  kind: string;
  payload: unknown;
  created_at: string;
};

export type ApplicationStatusHistoryEntryDto = {
  id: string;
  status: ApplicationStatus;
  movedAt: string;
  fromStatus: ApplicationStatus | null;
};

export type ApplicationAnalyticsClassification = {
  roleCategory: string;
  industry: string;
  confidence: number;
  reason: string;
};

export type ApplicationDto = {
  id: string;
  company: string;
  role: string;
  platform: string | null;
  url: string | null;
  status: ApplicationStatus;
  jobDescription: string | null;
  notes: string | null;
  deadline: string | null;
  roleCategory: string | null;
  industry: string | null;
  analyticsConfidence: number | null;
  analyticsReason: string | null;
  createdAt: string;
  updatedAt: string;
  documentCount: number;
  resume: ApplicationResumeSummary | null;
  otherDocuments: ApplicationDocumentSummary[];
};

export type CreateApplicationInput = {
  company: string;
  role: string;
  platform?: string | null;
  url?: string | null;
  status?: ApplicationStatus;
  notes?: string | null;
  deadline?: string | null;
  resumeId?: string | null;
};

export type UpdateApplicationInput = Partial<CreateApplicationInput>;
