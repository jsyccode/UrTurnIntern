import crypto from "node:crypto";

// Short-lived, in-memory store mapping an OAuth `state` nonce to the app user
// who started the connect flow. In-memory is fine for local / single-instance
// dev (entries are lost on restart and expire after 10 minutes). For a
// multi-instance deployment this would move to a shared store.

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
