// ─── Governed Gemini gateway ─────────────────────────────────────────────────
// The single choke point every Gemini call goes through. It exists to survive the free tier:
//   1. SERIALIZE — all calls share one promise queue, so a score→tailor burst never fires two
//      requests back-to-back.
//   2. SPACE — consecutive calls to the same model are spaced by GEMINI_MIN_SPACING_MS to stay
//      under the per-minute request limit.
//   3. PREFLIGHT — if today's per-model daily budget is already spent, fail fast (AiQuotaError)
//      WITHOUT burning a doomed request.
//   4. COUNT — a successful call increments the shared daily counter; a real per-day 429 snaps the
//      bucket to exhausted so the UI reflects 0 immediately.
// Callers still wrap this in withAiRetry, which retries a per-minute 429 and fails fast on a
// per-day one (see aiRetryService).

import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import { AiQuotaError, classifyRateLimit } from "./aiRetryService.js";
import { capForModel, getUsage, incrementUsage, markExhausted } from "./aiUsageService.js";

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

export async function generateContentGoverned(args: GenerateContentArgs): Promise<GenerateContentResult> {
  const model = args.model;
  return enqueue(async () => {
    // Preflight the daily budget — don't spend a call we know will 429.
    if ((await getUsage(model)) >= capForModel(model)) throw new AiQuotaError("daily");

    // Space consecutive calls to this model.
    const wait = env.GEMINI_MIN_SPACING_MS - (Date.now() - (lastCallAt.get(model) ?? 0));
    if (wait > 0) await sleep(wait);
    lastCallAt.set(model, Date.now());

    try {
      const response = await getClient().models.generateContent(args);
      await incrementUsage(model);
      return response;
    } catch (err) {
      // A genuine per-day 429 means the true allowance is spent — snap the bucket to exhausted so
      // the budget UI corrects to 0. withAiRetry will surface this as AiQuotaError("daily").
      if (classifyRateLimit(err).kind === "perDay") await markExhausted(model);
      throw err;
    }
  });
}
