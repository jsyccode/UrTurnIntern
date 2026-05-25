export type ApplicationStatus =
  | "wishlist"
  | "applied"
  | "oa"
  | "interview"
  | "offer"
  | "rejected";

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

export type ApplicationDto = {
  id: string;
  company: string;
  role: string;
  platform: string | null;
  url: string | null;
  status: ApplicationStatus;
  notes: string | null;
  deadline: string | null;
  createdAt: string;
  updatedAt: string;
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
