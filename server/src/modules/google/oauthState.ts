import crypto from "node:crypto";

// Short-lived, in-memory store mapping an OAuth `state` nonce to the app user
// who started the connect flow. Shared by both the Calendar and Mail connect
// flows (see googleCalendarController.ts/googleMailController.ts) — nonces
// are cryptographically random and single-use, so sharing one Map between the
// two features carries no collision risk; this lives in the cross-cutting
// `google` module rather than under googleCalendar specifically because
// Mail depends on it too.
//
// In-memory is fine for local dev and for a single-instance deployment
// (entries are lost on restart and expire after 10 minutes anyway). Render's
// free Web Service tier runs exactly one instance, so this holds in
// production today. If this app ever moves to a multi-instance deployment,
// a state created on one instance wouldn't be visible on another that
// receives the OAuth callback — at that point this would need to move to a
// shared store (e.g. a Supabase table, following the same pattern as
// ai_gateway_pacing in server/src/modules/ai/aiGateway.ts).

type Entry = { userId: string; expiresAt: number };

const store = new Map<string, Entry>();
const TTL_MS = 10 * 60 * 1000;

export function createState(userId: string): string {
  const state = crypto.randomBytes(16).toString("hex");
  store.set(state, { userId, expiresAt: Date.now() + TTL_MS });
  return state;
}

// Returns the userId for a valid, unexpired state and removes it (single use),
// or null if missing/expired.
export function consumeState(state: string): string | null {
  const entry = store.get(state);
  if (!entry) return null;
  store.delete(state);
  if (entry.expiresAt < Date.now()) return null;
  return entry.userId;
}
