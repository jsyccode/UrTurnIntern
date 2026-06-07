import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../lib/supabase.js";
import { documentRowToDto } from "./documentTypes.js";
import type { DocumentDto, DocumentRow } from "./documentTypes.js";

const BUCKET = "application-documents";
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

// Confirms the application exists and belongs to the user. Mirrors the ownership
// check in jobContextService.analyzeJobDescription.
async function assertApplicationOwned(userId: string, applicationId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("applications")
    .select("id")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .single();

  if (error || !data) throw new Error("Application not found");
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
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer }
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
    })
    .select("*")
    .single();

  if (error) {
    // Best-effort cleanup so we don't leave an orphaned object in storage.
    await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
    throw new Error(error.message);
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
