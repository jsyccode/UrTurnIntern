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
  created_at: string;
  updated_at: string;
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
};

export type CreateApplicationInput = {
  company: string;
  role: string;
  platform?: string | null;
  url?: string | null;
  status?: ApplicationStatus;
  notes?: string | null;
  deadline?: string | null;
};

export type UpdateApplicationInput = Partial<CreateApplicationInput>;
