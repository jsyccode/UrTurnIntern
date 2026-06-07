import { supabaseAdmin } from "../../lib/supabase.js";
import { rowToDto } from "./resumeTypes.js";
import type {
  CreateResumeRequest,
  ResumeDto,
  ResumeRow,
  UpdateResumeRequest,
} from "./resumeTypes.js";

export async function listResumes(userId: string): Promise<ResumeDto[]> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as ResumeRow[]).map(rowToDto);
}

export async function getResume(userId: string, resumeId: string): Promise<ResumeDto> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .select("*")
    .eq("id", resumeId)
    .eq("user_id", userId)
    .single();

  if (error || !data) throw new Error("Resume not found");
  return rowToDto(data as ResumeRow);
}

export async function createResume(
  userId: string,
  input: CreateResumeRequest
): Promise<ResumeDto> {
  const { data, error } = await supabaseAdmin
    .from("resumes")
    .insert({
      user_id: userId,
      title: input.title,
      resume_json: input.resumeJson,
      source_document_id: input.sourceDocumentId ?? null,
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return rowToDto(data as ResumeRow);
}

export async function updateResume(
  userId: string,
  resumeId: string,
  input: UpdateResumeRequest
): Promise<ResumeDto> {
  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.resumeJson !== undefined) patch.resume_json = input.resumeJson;
  if (input.sourceDocumentId !== undefined) patch.source_document_id = input.sourceDocumentId;

  const { data, error } = await supabaseAdmin
    .from("resumes")
    .update(patch)
    .eq("id", resumeId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) throw new Error("Resume not found");
  return rowToDto(data as ResumeRow);
}

export async function deleteResume(userId: string, resumeId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("resumes")
    .delete()
    .eq("id", resumeId)
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
}
