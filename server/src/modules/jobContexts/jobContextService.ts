import { supabaseAdmin } from "../../lib/supabase.js";
import { jobContextRowToDto } from "./jobContextTypes.js";
import type { JobContextDto, JobContextRow } from "./jobContextTypes.js";
import { extractJobContextWithAi } from "../ai/jobContextAiService.js";

export async function getJobContextForApplication(
  userId: string,
  applicationId: string
): Promise<JobContextDto | null> {
  const { data, error } = await supabaseAdmin
    .from("job_contexts")
    .select("*")
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data ? jobContextRowToDto(data as JobContextRow) : null;
}

export async function analyzeJobDescription(
  userId: string,
  applicationId: string,
  sourceUrl: string | null,
  sourceText: string
): Promise<JobContextDto> {
  // Ownership check: the application must belong to this user.
  const { data: appData, error: appError } = await supabaseAdmin
    .from("applications")
    .select("company, role")
    .eq("id", applicationId)
    .eq("user_id", userId)
    .single();

  if (appError || !appData) throw new Error("Application not found");

  const contextJson = await extractJobContextWithAi({
    company: appData.company as string,
    role: appData.role as string,
    sourceText,
  });

  const { data, error } = await supabaseAdmin
    .from("job_contexts")
    .upsert(
      {
        user_id: userId,
        application_id: applicationId,
        source_url: sourceUrl,
        source_text: sourceText,
        context_json: contextJson,
        status: "ready",
        confidence: contextJson.confidence,
        error_message: null,
      },
      { onConflict: "application_id" }
    )
    .select("*")
    .single();

  if (error) throw new Error(error.message);
  return jobContextRowToDto(data as JobContextRow);
}
