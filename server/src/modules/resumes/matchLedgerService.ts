import { z } from "zod";
import type { UserLedger } from "./matchService.js";

// ─── User truth-ledger wire format ────────────────────────────────────────────
// The ledger is SESSION-ONLY by design: the client holds the user's accept/reject decisions and
// sends the full set with each re-score. Nothing is persisted server-side — "I have this" is a
// working override, but the résumé itself still needs the evidence, so a fresh page load must show
// the honest résumé-based verdicts again. The scorer consumes a Map keyed by canonical reqKey.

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
