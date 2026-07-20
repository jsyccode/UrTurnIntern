// ─── Governed Gemini gateway ─────────────────────────────────────────────────
// The single choke point every Gemini call goes through. It exists to survive the free tier:
//   1. SERIALIZE — all calls share one promise queue, so a score→tailor burst never fires two
//      requests back-to-back.
//   2. SPACE — consecutive calls to the same model are spaced by GEMINI_MIN_SPACING_MS to stay
//      under the per-minute request limit.
//   3. CROSS-PROCESS PACING (opt-in) — see below. Lets the scheduled Gmail-scan cron process
//      (a separate OS process from the live server) yield to recent activity from any process.
// Quota enforcement itself is the API's 429, classified and retried by withAiRetry (per-minute
// waits, per-day fails fast with a clear message).

import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import { supabaseAdmin } from "../../lib/supabase.js";

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured on the server");
  if (!client) {
    client = new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      // Cap each call: an explicit request timeout (vs undici's silent 300s default that let a stall
      // hang 5 min), and attempts:1 to DISABLE the SDK's hidden internal retry (defaults to 5) — a
      // stalled call would otherwise be re-tried up to 5× before surfacing. withAiRetry owns retries.
      httpOptions: { timeout: env.GEMINI_REQUEST_TIMEOUT_MS, retryOptions: { attempts: 1 } },
    });
  }
  return client;
}

type GenerateContentArgs = Parameters<GoogleGenAI["models"]["generateContent"]>[0];
type GenerateContentResult = Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;

// One global queue serializes every AI call; lastCallAt enforces per-model spacing.
let queue: Promise<unknown> = Promise.resolve();
const lastCallAt = new Map<string, number>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Chain onto the queue and run regardless of the previous task's outcome; reset the queue tail to a
// resolved promise so one failure never poisons later calls.
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

// How long to wait before a call to `model`, given when it (or another process, once
// cross-process pacing is on) last dispatched a call to that same model. Pure and exported so it's
// unit-testable without touching Supabase. `lastCalledAt: null` (no prior call recorded, or a
// failed shared-state read) always yields 0 — never block on absence of data.
export function computeSpacingWait(lastCalledAt: number | null, spacingMs: number, now: number): number {
  return Math.max(0, spacingMs - (now - (lastCalledAt ?? -Infinity)));
}

// ─── Cross-process pacing (opt-in) ───────────────────────────────────────────
// `queue`/`lastCallAt` above are in-memory, so the live server and the scheduled
// `pollMail.ts` cron script (a separate OS process) each pace their own calls with zero
// awareness of the other, despite sharing one Gemini quota per model. `ai_gateway_pacing`
// (a Supabase table, one row per model) closes that gap — but ONLY for whichever process
// opts in via `enableCrossProcessPacing()`. Today that's just pollMail.ts: it's the one
// process capable of firing many calls back-to-back in a loop, so it's the one that yields.
// The 4 live interactive AI features (tailoring chat, résumé parse, match judge, job-context
// extraction) never opt in and never pay a DB round-trip or wait for this.
//
// This is a best-effort spacing SIGNAL, not mutual exclusion. It does not prevent two
// overlapping pollMail.ts runs from colliding with each other (both could read the same
// stale row and both proceed) — that needs a real lock (e.g. a Postgres advisory lock) and
// is a deliberately separate, deferred concern. It also only ever compares "time since the
// last call was DISPATCHED elsewhere," never "is that other call still running" — so a slow
// call on one process never blocks the other for its full duration, only for up to
// GEMINI_MIN_SPACING_MS.
let crossProcessPacingEnabled = false;

export function enableCrossProcessPacing(): void {
  crossProcessPacingEnabled = true;
}

// Exported so pollMail.ts's own startup can be asserted in a test without any Supabase mocking.
export function isCrossProcessPacingEnabled(): boolean {
  return crossProcessPacingEnabled;
}

async function readSharedLastCalledAt(model: string): Promise<number | null> {
  try {
    const { data } = await supabaseAdmin
      .from("ai_gateway_pacing")
      .select("last_called_at")
      .eq("model", model)
      .maybeSingle();
    return data ? new Date(data.last_called_at).getTime() : null;
  } catch {
    return null; // Fail open: a DB hiccup must never block an AI call.
  }
}

async function writeSharedLastCalledAt(model: string, at: number): Promise<void> {
  await supabaseAdmin
    .from("ai_gateway_pacing")
    .upsert({ model, last_called_at: new Date(at).toISOString() }, { onConflict: "model" });
}

export async function generateContentGoverned(args: GenerateContentArgs): Promise<GenerateContentResult> {
  const model = args.model;
  return enqueue(async () => {
    const now = Date.now();
    let wait = computeSpacingWait(lastCallAt.get(model) ?? null, env.GEMINI_MIN_SPACING_MS, now);

    if (crossProcessPacingEnabled) {
      const sharedLastCalledAt = await readSharedLastCalledAt(model);
      const sharedWait = computeSpacingWait(sharedLastCalledAt, env.GEMINI_MIN_SPACING_MS, now);
      wait = Math.max(wait, sharedWait); // Combine into one sleep, never sleep twice.
    }

    if (wait > 0) await sleep(wait);

    // Record at dispatch time (not completion) so the shared signal reflects "someone is
    // calling this model right now" regardless of whether the call goes on to succeed or 429 —
    // exactly the case cross-process visibility needs to catch.
    const dispatchAt = Date.now();
    lastCallAt.set(model, dispatchAt);

    if (crossProcessPacingEnabled) {
      // Awaited deliberately: pollMail.ts calls process.exit() right after its batch
      // finishes, which would otherwise race an unawaited write and could silently drop it.
      await writeSharedLastCalledAt(model, dispatchAt).catch(() => {});
    } else {
      // Fire-and-forget for the 4 interactive call sites — never add latency to a live user
      // request. The .catch is required, not optional: an unhandled promise rejection
      // crashes the Node process.
      void writeSharedLastCalledAt(model, dispatchAt).catch(() => {});
    }

    try {
      return await getClient().models.generateContent(args);
    } catch (err) {
      console.error("[aiGateway] Gemini SDK error:", err);
      throw err;
    }
  });
}
