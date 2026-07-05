import { z } from "zod";
import { supabaseAdmin } from "../../lib/supabase.js";
import type { UserLedger } from "./matchService.js";

// ─── Wire format ──────────────────────────────────────────────────────────────
// The ledger is stored/transmitted as a flat array (jsonb-friendly). The scorer
// consumes a Map keyed by canonical reqKey, so we convert at the boundaries.

export const ledgerEntrySchema = z.object({
  reqKey: z.string().min(1),
  verdict: z.enum(["accepted", "rejected"]),
  snippet: z.string().optional(),
});

export const ledgerSchema = z.array(ledgerEntrySchema);

export type LedgerEntryWire = z.infer<typeof ledgerEntrySchema>;

/** Convert the wire array into the Map the scorer expects. Last write wins per key. */
export function ledgerToMap(entries: LedgerEntryWire[]): UserLedger {
  const map: UserLedger = new Map();
  for (const e of entries) {
    map.set(e.reqKey, { verdict: e.verdict, snippet: e.snippet });
  }
  return map;
}

// ─── Persistence (resume_match_ledgers) ──────────────────────────────────────

export async function getMatchLedger(
  userId: string,
  resumeId: string,
  applicationId: string
): Promise<LedgerEntryWire[]> {
  const { data, error } = await supabaseAdmin
    .from("resume_match_ledgers")
    .select("ledger")
    .eq("user_id", userId)
    .eq("resume_id", resumeId)
    .eq("application_id", applicationId)
    .maybeSingle();
  if (error || !data) return [];
  const parsed = ledgerSchema.safeParse((data as { ledger: unknown }).ledger);
  return parsed.success ? parsed.data : [];
}

export async function saveMatchLedger(
  userId: string,
  resumeId: string,
  applicationId: string,
  entries: LedgerEntryWire[]
): Promise<void> {
  const { error } = await supabaseAdmin.from("resume_match_ledgers").upsert(
    {
      user_id: userId,
      resume_id: resumeId,
      application_id: applicationId,
      ledger: entries,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,resume_id,application_id" }
  );
  if (error) throw new Error(error.message);
}
