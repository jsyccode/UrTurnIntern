import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../lib/supabase.js";
import { fetchOwnedRow } from "../../lib/ownership.js";
import { documentRowToDto } from "./documentTypes.js";
import type { DocumentDto, DocumentKind, DocumentRow } from "./documentTypes.js";

const BUCKET = "application-documents";
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

// Confirms the application exists and belongs to the user.
async function assertApplicationOwned(userId: string, applicationId: string): Promise<void> {
  await fetchOwnedRow("applications", "id", applicationId, userId, "Application not found");
}

// At most one document per application is treated as "the resume" at a time.
// Tagging a document (or a subsequent upload) as "resume" demotes any other
// resume-tagged document for the same application, and clears a library
// resume link on the application (if any) so the two sources never disagree
// about which résumé is active. `keepDocumentId` excludes the document that
// is itself becoming the resume, if it already has an id.
async function claimResumeSlot(
  userId: string,
  applicationId: string,
  keepDocumentId?: string
): Promise<void> {
  let demote = supabaseAdmin
    .from("documents")
    .update({ kind: "other" satisfies DocumentKind })
    .eq("application_id", applicationId)
    .eq("user_id", userId)
    .eq("kind", "resume" satisfies DocumentKind);
  if (keepDocumentId) demote = demote.neq("id", keepDocumentId);
  await demote;

  await supabaseAdmin
    .from("applications")
    .update({ resume_id: null })
    .eq("id", applicationId)
    .eq("user_id", userId);
}

async function signUrl(storagePath: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export async function listDocuments(
  userId: string,
  applicationId: string
): Promise<DocumentDto[]> {
  const { data, error } = await supabaseAdmin
    .from("documents")
    .select("*")
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as DocumentRow[];
  return Promise.all(
    rows.map(async (row) => documentRowToDto(row, await signUrl(row.storage_path)))
  );
}

export async function uploadDocument(
  userId: string,
  applicationId: string,
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  kind: DocumentKind = "other"
): Promise<DocumentDto> {
  await assertApplicationOwned(userId, applicationId);

  const storagePath = `${userId}/${applicationId}/${randomUUID()}-${file.originalname}`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype || "application/octet-stream",
      upsert: false,
    });

  if (uploadError) throw new Error(uploadError.message);

  const { data, error } = await supabaseAdmin
    .from("documents")
    .insert({
      user_id: userId,
      application_id: applicationId,
      file_name: file.originalname,
      storage_path: storagePath,
      mime_type: file.mimetype || null,
      size_bytes: file.size,
      kind,
    })
    .select("*")
    .single();

  if (error) {
    // Best-effort cleanup so we don't leave an orphaned object in storage.
    await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
    throw new Error(error.message);
  }

  if (kind === "resume") {
    await claimResumeSlot(userId, applicationId, (data as DocumentRow).id);
  }

  const row = data as DocumentRow;
  return documentRowToDto(row, await signUrl(row.storage_path));
}

export async function deleteDocument(
  userId: string,
  applicationId: string,
  documentId: string
): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .single();

  if (error || !data) throw new Error("Document not found");

  const row = data as DocumentRow;
  await supabaseAdmin.storage.from(BUCKET).remove([row.storage_path]);

  const { error: deleteError } = await supabaseAdmin
    .from("documents")
    .delete()
    .eq("id", documentId)
    .eq("user_id", userId);

  if (deleteError) throw new Error(deleteError.message);
}

export async function updateDocumentKind(
  userId: string,
  applicationId: string,
  documentId: string,
  kind: DocumentKind
): Promise<DocumentDto> {
  if (kind === "resume") {
    await claimResumeSlot(userId, applicationId, documentId);
  }

  const { data, error } = await supabaseAdmin
    .from("documents")
    .update({ kind })
    .eq("id", documentId)
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .select("*")
    .single();

  if (error || !data) throw new Error("Document not found");

  const row = data as DocumentRow;
  return documentRowToDto(row, await signUrl(row.storage_path));
}
