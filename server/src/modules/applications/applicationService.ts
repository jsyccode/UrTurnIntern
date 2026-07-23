import { supabaseAdmin } from "../../lib/supabase.js";
import { fetchOwnedRow } from "../../lib/ownership.js";
import { applicationStatusSchema } from "./applicationSchema.js";
import type {
  ActivityEventRow,
  ApplicationAnalyticsClassification,
  ApplicationDocumentSummary,
  ApplicationDto,
  ApplicationResumeSummary,
  ApplicationRow,
  ApplicationStatusHistoryEntryDto,
  CreateApplicationInput,
  UpdateApplicationInput,
} from "./applicationTypes.js";
import type { DocumentKind } from "../documents/documentTypes.js";

// Service layer that performs DB operations using `supabaseAdmin`.
// `supabaseAdmin` is created with a secret key, so it can perform
// privileged operations; we still scope queries by `user_id` to enforce
// per-user isolation at the application level.

type JoinedDocument = { id: string; file_name: string; kind: DocumentKind };
type JoinedResume = { id: string; title: string };

type ApplicationWithJobContext = ApplicationRow & {
  job_contexts?:
    | { status: string; context_json: unknown; source_text: string | null }
    | { status: string; context_json: unknown; source_text: string | null }[]
    | null;
  documents?: JoinedDocument[] | null;
  resumes?: JoinedResume | JoinedResume[] | null;
};

// The 7 valid statuses are enumerated once, in applicationStatusSchema (zod).
export function isApplicationStatus(value: unknown): value is ApplicationRow["status"] {
  return applicationStatusSchema.safeParse(value).success;
}

export function getStatusPayload(payload: unknown): {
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

export function getAnalyticsClassification(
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

// Pure derivation of "which résumé is submitted for this application", from
// a (possibly joined) library résumé and the application's documents. A
// library résumé takes precedence — the service layer only leaves both set
// simultaneously in the moment between one being claimed and the other being
// demoted, never at rest — falling back to a document tagged kind="resume".
export function deriveResumeSummary(
  libraryResume: JoinedResume | null,
  documents: JoinedDocument[]
): ApplicationResumeSummary | null {
  if (libraryResume) {
    return { source: "library", id: libraryResume.id, title: libraryResume.title };
  }
  const uploaded = documents.find((doc) => doc.kind === "resume");
  return uploaded ? { source: "upload", id: uploaded.id, fileName: uploaded.file_name } : null;
}

export function toDto(row: ApplicationWithJobContext): ApplicationDto {
  const analytics = getAnalyticsClassification(row);
  const contexts = Array.isArray(row.job_contexts)
    ? row.job_contexts
    : row.job_contexts
      ? [row.job_contexts]
      : [];
  const jobDescription = contexts.find((context) => typeof context.source_text === "string")?.source_text ?? null;

  const documents = row.documents ?? [];
  const libraryResume = Array.isArray(row.resumes) ? (row.resumes[0] ?? null) : (row.resumes ?? null);
  const otherDocuments: ApplicationDocumentSummary[] = documents
    .filter((doc) => doc.kind !== "resume")
    .map((doc) => ({ id: doc.id, fileName: doc.file_name, kind: doc.kind }));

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
    documentCount: documents.length,
    resume: deriveResumeSummary(libraryResume, documents),
    otherDocuments,
  };
}

// Shared embed so every mutation returns a DTO with the same joined shape
// listApplications produces — otherwise the row returned right after an
// insert/update would look like it has no documents/resume until the next
// full refetch.
const APPLICATION_SELECT =
  "*, job_contexts(status, context_json, source_text), documents(id, file_name, kind), resumes(id, title)";

export async function listApplications(userId: string): Promise<ApplicationDto[]> {
  // Query all applications for the given user, newest first.
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select(APPLICATION_SELECT)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ApplicationWithJobContext[]).map(toDto);
}

// Confirms `resumeId` belongs to `userId` before it's allowed onto an
// application — the DB FK only enforces the row exists, not who owns it.
async function assertResumeOwned(userId: string, resumeId: string): Promise<void> {
  await fetchOwnedRow("resumes", "id", resumeId, userId, "Resume not found");
}

export async function createApplication(
  userId: string,
  input: CreateApplicationInput
): Promise<ApplicationDto> {
  if (input.resumeId) await assertResumeOwned(userId, input.resumeId);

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
      resume_id: input.resumeId ?? null,
    })
    .select(APPLICATION_SELECT)
    .single();

  if (error) throw new Error(error.message);
  return toDto(data as ApplicationWithJobContext);
}

export async function updateApplication(
  userId: string,
  applicationId: string,
  input: UpdateApplicationInput
): Promise<ApplicationDto> {
  if (input.resumeId) await assertResumeOwned(userId, input.resumeId);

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
  if (input.resumeId !== undefined) patch.resume_id = input.resumeId;

  const { data, error } = await supabaseAdmin
    .from("applications")
    .update(patch)
    .eq("id", applicationId)
    .eq("user_id", userId)
    .select(APPLICATION_SELECT)
    .single();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Application not found");

  // Picking a library resume supersedes any uploaded-file resume — demote it
  // so the two sources never disagree about which résumé is active.
  if (input.resumeId) {
    await supabaseAdmin
      .from("documents")
      .update({ kind: "other" satisfies DocumentKind })
      .eq("application_id", applicationId)
      .eq("user_id", userId)
      .eq("kind", "resume" satisfies DocumentKind);
  }

  return toDto(data as ApplicationWithJobContext);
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

// Pure assembly of the status-history timeline from a status_changed event
// list plus the application's own row. Split out from getApplicationStatusHistory
// so it can be unit tested without a DB connection.
export function buildStatusHistory(
  application: { id: string; status: ApplicationRow["status"]; created_at: string },
  events: ActivityEventRow[]
): ApplicationStatusHistoryEntryDto[] {
  const statusEvents = events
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

  return buildStatusHistory(application, events as ActivityEventRow[]);
}
