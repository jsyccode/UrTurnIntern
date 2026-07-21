import { supabaseAdmin } from "../../lib/supabase.js";
import type {
  ActivityEventRow,
  ApplicationAnalyticsClassification,
  ApplicationDto,
  ApplicationRow,
  ApplicationStatusHistoryEntryDto,
  CreateApplicationInput,
  UpdateApplicationInput,
} from "./applicationTypes.js";

// Service layer that performs DB operations using `supabaseAdmin`.
// `supabaseAdmin` is created with a secret key, so it can perform
// privileged operations; we still scope queries by `user_id` to enforce
// per-user isolation at the application level.

type ApplicationWithJobContext = ApplicationRow & {
  job_contexts?:
    | { status: string; context_json: unknown; source_text: string | null }
    | { status: string; context_json: unknown; source_text: string | null }[]
    | null;
  documents?: { id: string }[] | null;
};

const APPLICATION_STATUSES = new Set([
  "wishlist",
  "applied",
  "oa",
  "interview",
  "offer",
  "rejected",
  "ghosted",
]);

function isApplicationStatus(value: unknown): value is ApplicationRow["status"] {
  return typeof value === "string" && APPLICATION_STATUSES.has(value);
}

function getStatusPayload(payload: unknown): {
  oldStatus: ApplicationRow["status"] | null;
  newStatus: ApplicationRow["status"] | null;
} {
  if (!payload || typeof payload !== "object") {
    return { oldStatus: null, newStatus: null };
  }

  const data = payload as { old_status?: unknown; new_status?: unknown };
  return {
    oldStatus: isApplicationStatus(data.old_status) ? data.old_status : null,
    newStatus: isApplicationStatus(data.new_status) ? data.new_status : null,
  };
}

function getAnalyticsClassification(
  row: ApplicationWithJobContext
): ApplicationAnalyticsClassification | null {
  const contexts = Array.isArray(row.job_contexts)
    ? row.job_contexts
    : row.job_contexts
      ? [row.job_contexts]
      : [];
  const readyContext = contexts.find((context) => context.status === "ready");
  const contextJson = readyContext?.context_json;
  if (!contextJson || typeof contextJson !== "object") return null;

  const classification = (contextJson as {
    analyticsClassification?: Partial<ApplicationAnalyticsClassification>;
  }).analyticsClassification;
  if (!classification) return null;

  return {
    roleCategory:
      typeof classification.roleCategory === "string" ? classification.roleCategory : "Other",
    industry:
      typeof classification.industry === "string" ? classification.industry : "Unknown industry",
    confidence:
      typeof classification.confidence === "number" ? classification.confidence : 0,
    reason: typeof classification.reason === "string" ? classification.reason : "",
  };
}

function toDto(row: ApplicationWithJobContext): ApplicationDto {
  const analytics = getAnalyticsClassification(row);
  const contexts = Array.isArray(row.job_contexts)
    ? row.job_contexts
    : row.job_contexts
      ? [row.job_contexts]
      : [];
  const jobDescription = contexts.find((context) => typeof context.source_text === "string")?.source_text ?? null;

  // Map database row column names to the DTO shape consumed by the API.
  return {
    id: row.id,
    company: row.company,
    role: row.role,
    platform: row.platform,
    url: row.url,
    status: row.status,
    jobDescription,
    notes: row.job_description,
    deadline: row.deadline,
    roleCategory: analytics?.roleCategory ?? null,
    industry: analytics?.industry ?? null,
    analyticsConfidence: analytics?.confidence ?? null,
    analyticsReason: analytics?.reason ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    documentCount: row.documents?.length ?? 0,
  };
}

export async function listApplications(userId: string): Promise<ApplicationDto[]> {
  // Query all applications for the given user, newest first.
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("*, job_contexts(status, context_json, source_text), documents(id)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ApplicationWithJobContext[]).map(toDto);
}

export async function createApplication(
  userId: string,
  input: CreateApplicationInput
): Promise<ApplicationDto> {
  // Insert a new application row for the authenticated user.
  // Normalize optional fields to `null` so DB columns receive a known value.
  const { data, error } = await supabaseAdmin
    .from("applications")
    .insert({
      user_id: userId,
      company: input.company,
      role: input.role,
      platform: input.platform ?? null,
      url: input.url ?? null,
      status: input.status ?? "wishlist",
      job_description: input.notes ?? null,
      deadline: input.deadline ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return toDto(data as ApplicationRow);
}

export async function updateApplication(
  userId: string,
  applicationId: string,
  input: UpdateApplicationInput
): Promise<ApplicationDto> {
  // Build a patch object only containing provided fields so we don't
  // overwrite columns unintentionally.
  const patch: Record<string, unknown> = {};
  if (input.company !== undefined) patch.company = input.company;
  if (input.role !== undefined) patch.role = input.role;
  if (input.platform !== undefined) patch.platform = input.platform;
  if (input.url !== undefined) patch.url = input.url;
  if (input.status !== undefined) patch.status = input.status;
  if (input.notes !== undefined) patch.job_description = input.notes;
  if (input.deadline !== undefined) patch.deadline = input.deadline;

  const { data, error } = await supabaseAdmin
    .from("applications")
    .update(patch)
    .eq("id", applicationId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Application not found");
  return toDto(data as ApplicationRow);
}

export async function deleteApplication(
  userId: string,
  applicationId: string
): Promise<void> {
  // Delete the row only if it belongs to the authenticated user.
  const { error } = await supabaseAdmin
    .from("applications")
    .delete()
    .eq("id", applicationId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}

export async function getApplicationStatusHistory(
  userId: string,
  applicationId: string
): Promise<ApplicationStatusHistoryEntryDto[]> {
  const { data: application, error: applicationError } = await supabaseAdmin
    .from("applications")
    .select("id, status, created_at")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .single();

  if (applicationError) throw new Error(applicationError.message);
  if (!application) throw new Error("Application not found");

  const { data: events, error: eventsError } = await supabaseAdmin
    .from("activity_events")
    .select("id, payload, created_at, kind, application_id, user_id")
    .eq("application_id", applicationId)
    .eq("user_id", userId)
    .eq("kind", "status_changed")
    .order("created_at", { ascending: true });

  if (eventsError) throw new Error(eventsError.message);

  const statusEvents = (events as ActivityEventRow[])
    .map((event) => {
      const { oldStatus, newStatus } = getStatusPayload(event.payload);
      if (!newStatus) return null;
      return {
        id: event.id,
        status: newStatus,
        movedAt: event.created_at,
        fromStatus: oldStatus,
      };
    })
    .filter((event): event is ApplicationStatusHistoryEntryDto => Boolean(event));

  const firstStatus = statusEvents[0]?.fromStatus ?? application.status;

  return [
    {
      id: `${application.id}-created`,
      status: firstStatus,
      movedAt: application.created_at,
      fromStatus: null,
    },
    ...statusEvents,
  ];
}
