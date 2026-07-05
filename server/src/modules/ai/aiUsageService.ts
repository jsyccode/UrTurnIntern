// ─── Free-tier daily usage counter ───────────────────────────────────────────
// A shared, global tally of Gemini calls per model bucket for the current Pacific day (the free
// quota resets at midnight America/Los_Angeles). Backed by the `ai_usage_daily` table so it
// survives server restarts and gives the client a "N actions left today" number. Every operation
// is best-effort: a counter failure must never block or break an actual AI call.

import { supabaseAdmin } from "../../lib/supabase.js";
import { env } from "../../config/env.js";

// YYYY-MM-DD in America/Los_Angeles (en-CA formats as ISO date), matching Gemini's quota reset.
export function pacificDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// The soft daily cap for a model's bucket. GEMINI_PARSE_MODEL (3.5-flash) and GEMINI_MODEL
// (3.1-flash-lite) have separate free-tier buckets, so they carry separate caps.
export function capForModel(model: string): number {
  return model === env.GEMINI_PARSE_MODEL ? env.GEMINI_PARSE_DAILY_CAP : env.GEMINI_DAILY_CAP;
}

export async function getUsage(model: string): Promise<number> {
  try {
    const { data } = await supabaseAdmin
      .from("ai_usage_daily")
      .select("count")
      .eq("model", model)
      .eq("usage_date", pacificDate())
      .maybeSingle();
    return (data as { count?: number } | null)?.count ?? 0;
  } catch {
    return 0; // best-effort: never block a call because the counter read failed
  }
}

export async function getRemaining(model: string): Promise<number> {
  return Math.max(0, capForModel(model) - (await getUsage(model)));
}

export async function incrementUsage(model: string): Promise<void> {
  try {
    await supabaseAdmin.rpc("increment_ai_usage", { p_model: model, p_date: pacificDate() });
  } catch {
    // best-effort counter
  }
}

// Mark a model's bucket spent for the day. Called when the API returns a real per-day 429 even
// though our soft cap wasn't reached (i.e. the true free limit is lower than the configured cap):
// snapping the count to the cap corrects the displayed budget to 0 so the UI stops sending.
export async function markExhausted(model: string): Promise<void> {
  try {
    await supabaseAdmin.from("ai_usage_daily").upsert(
      { model, usage_date: pacificDate(), count: capForModel(model), updated_at: new Date().toISOString() },
      { onConflict: "model,usage_date" }
    );
  } catch {
    // best-effort
  }
}
