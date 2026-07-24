// ─── AI call retry + quota classification ────────────────────────────────────
// Wraps every Gemini call. Distinguishes the two very different 429s the free tier throws:
//   • per-DAY exhaustion (or a retired model reporting `limit: 0`) — hopeless until the quota
//     resets at midnight Pacific, so we FAIL FAST with a clear message instead of stalling.
//   • per-MINUTE burst — recovers in seconds, so we wait the API-provided `retryDelay` and retry.
// Transient 5xx / "overloaded" / malformed-JSON errors keep a short exponential backoff.

import { AiFormatError } from "./aiJsonService.js";

// Up to 3 retries for transient 5xx / "high demand" (503) / malformed JSON. The longer tail (≈23s
// total) rides out short Gemini demand spikes so they don't surface to the user; capped so a busy
// call doesn't hold the serialized AI queue too long.
const TRANSIENT_5XX_DELAYS_MS = [2000, 6000, 15000];
const MAX_MINUTE_RETRIES = 1; // one wait-and-retry for a per-minute limit
const MINUTE_RETRY_CAP_MS = 20000; // never wait longer than this on a per-minute retry
const MAX_TIMEOUT_RETRIES = 1; // one quick retry for a request timeout / network stall
const TIMEOUT_RETRY_DELAY_MS = 1000;

/**
 * The single, closed set of reasons an AI call can fail. Every AI error the user might see maps to
 * exactly ONE of these, so the message, the HTTP status, and the client's behaviour are all derived
 * from one discriminant instead of ad-hoc message-string matching:
 *  - "ai_daily_quota"  → today's per-model free-tier request cap is spent (won't recover until reset).
 *  - "ai_minute_quota" → the per-minute burst limit was hit and a short retry still failed.
 *  - "ai_overloaded"   → the model is overloaded / "high demand" (503) — recovers on its own shortly.
 *  - "ai_timeout"      → the request timed out or the network stalled; the call never returned.
 *  - "ai_upstream"     → a generic upstream 5xx (500/502) from Google.
 *  - "ai_bad_response" → the model answered, but the output was unreadable / wrong-shaped.
 *  - "ai_unknown"      → anything we couldn't classify (client-side fallback only).
 */
export type AiErrorCode =
  | "ai_daily_quota"
  | "ai_minute_quota"
  | "ai_overloaded"
  | "ai_timeout"
  | "ai_upstream"
  | "ai_bad_response"
  | "ai_unknown";

// Plain, user-facing sentence for each code. These are the strings that reach the score panel, so
// each says what broke AND whether trying again will help — no stack traces, no jargon.
export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  ai_daily_quota: "You've reached today's free AI limit. It resets at midnight Pacific — please try again tomorrow.",
  ai_minute_quota: "The AI is busy right now (per-minute limit). Wait a few seconds and try again.",
  ai_overloaded: "The AI service is overloaded right now. Please try again in a moment.",
  ai_timeout: "The AI took too long to respond. Please try again in a moment.",
  ai_upstream: "The AI service hit an error. Please try again in a moment.",
  ai_bad_response: "The AI returned an unreadable response. Please try again.",
  ai_unknown: "Something went wrong talking to the AI. Please try again.",
};

// HTTP status each code maps to at the API boundary. Quota is an expected 429 (carrying its
// machine-readable code); the rest mirror the upstream failure class so the response is honest.
export const AI_ERROR_HTTP_STATUS: Record<AiErrorCode, number> = {
  ai_daily_quota: 429,
  ai_minute_quota: 429,
  ai_overloaded: 503,
  ai_timeout: 504,
  ai_upstream: 502,
  ai_bad_response: 502,
  ai_unknown: 500,
};

/**
 * Every classified AI failure. `code` is the discriminant the error handler and the client branch on;
 * `retryAfterMs` (per-minute limit only) carries the API-suggested wait. Once an operation throws this
 * it is TERMINAL — withAiRetry never re-retries an already-classified error.
 */
export class AiServiceError extends Error {
  readonly code: AiErrorCode;
  readonly retryAfterMs: number | undefined;
  constructor(code: AiErrorCode, retryAfterMs?: number) {
    super(AI_ERROR_MESSAGES[code]);
    this.name = "AiServiceError";
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

// Detects a rate-limit error even in the SDK's bare "Retryable HTTP Error: Too Many Requests" form
// (numeric status + quota body stripped) that used to slip past this guard and surface as a raw 500.
export function isRateLimitError(error: unknown): boolean {
  const errorLike = error as { status?: number; code?: number; error?: { code?: number } };
  const statusCode = errorLike.status ?? errorLike.code ?? errorLike.error?.code;
  if (statusCode === 429) return true;
  const msg = rawMessage(error).toLowerCase();
  // With the SDK's internal retry disabled (attempts:1), a 429 surfaces as a bare
  // "Retryable HTTP Error: Too Many Requests" whose numeric status + quota body are STRIPPED — so it
  // matches neither `.status === 429` nor "rate limit"/"quota". Match the canonical 429 phrasings too,
  // or the whole rate-limit path (classify → wait → retry → AiServiceError) is bypassed and a recoverable
  // per-minute burst leaks out as a generic 500 (the "Too Many Requests" 500 the user hit).
  return (
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("too many requests") ||
    msg.includes("resource_exhausted") ||
    msg.includes("429")
  );
}

export type RateLimitKind = "perDay" | "perMinute" | "unknown";

/**
 * Inspect a Gemini rate-limit error to decide whether it's a per-day or per-minute cap, and how
 * long the API asked us to wait. Reads the structured error body (`error.details[].violations[]
 * .quotaId` + RetryInfo.retryDelay) when present, and falls back to scanning the message text.
 * A single 429 can list BOTH per-minute and per-day violations — per-day is the binding (worse)
 * one, so any per-day signal (or a `limit: 0` allowance) classifies the whole error as per-day.
 */
export function classifyRateLimit(error: unknown): { kind: RateLimitKind; retryDelayMs?: number } {
  const raw = rawMessage(error);
  const lower = raw.toLowerCase();
  let retryDelayMs: number | undefined;
  let hasPerDay = false;
  let hasPerMinute = false;

  const body = tryParseErrorBody(raw);
  const details = body?.error?.details;
  if (Array.isArray(details)) {
    for (const rawDetail of details) {
      const d = rawDetail as { retryDelay?: unknown; violations?: unknown };
      if (typeof d.retryDelay === "string") {
        const secs = parseFloat(d.retryDelay); // e.g. "7.05s" → 7.05
        if (!Number.isNaN(secs)) retryDelayMs = Math.round(secs * 1000);
      }
      if (Array.isArray(d.violations)) {
        for (const rawViolation of d.violations) {
          const v = rawViolation as { quotaId?: unknown };
          const q = String(v.quotaId ?? "").toLowerCase();
          if (q.includes("perday")) hasPerDay = true;
          else if (q.includes("perminute")) hasPerMinute = true;
        }
      }
    }
  }

  // Text fallbacks (covers errors without a structured body).
  if (!hasPerDay && (lower.includes("perday") || lower.includes("per day"))) hasPerDay = true;
  if (!hasPerMinute && (lower.includes("perminute") || lower.includes("per minute"))) hasPerMinute = true;
  // A zero allowance (retired/disabled model) won't recover in a minute — treat as per-day.
  const limitZero = /limit:\s*0(\D|$)/.test(lower);

  const result: { kind: RateLimitKind; retryDelayMs?: number } = { kind: "unknown" };
  if (retryDelayMs !== undefined) result.retryDelayMs = retryDelayMs;
  if (hasPerDay || limitZero) result.kind = "perDay";
  else if (hasPerMinute) result.kind = "perMinute";
  return result;
}

export async function withAiRetry<T>(operation: () => Promise<T>): Promise<T> {
  let fivexxAttempt = 0;
  let minuteRetries = 0;
  let timeoutRetries = 0;

  for (;;) {
    try {
      return await operation();
    } catch (err) {
      // An already-classified AI error (from the gateway, or a nested retry) is terminal — never retry it.
      if (err instanceof AiServiceError) throw err;

      // A request timeout / network stall: the call never returned a usable response (not a quota or
      // model error). Retry once quickly to clear a blip, then fail with a clear, honest message
      // instead of surfacing a raw undici "fetch failed" / hanging.
      if (isTimeoutOrNetworkError(err)) {
        if (timeoutRetries >= MAX_TIMEOUT_RETRIES) {
          console.error("[aiRetry] AI request timed out / network error after retry:", rawMessage(err).slice(0, 300));
          throw new AiServiceError("ai_timeout");
        }
        timeoutRetries += 1;
        await sleep(TIMEOUT_RETRY_DELAY_MS);
        continue;
      }

      if (isRateLimitError(err)) {
        const cls = classifyRateLimit(err);
        if (cls.kind === "perDay") {
          console.error("[aiRetry] daily free-tier quota exhausted:", rawMessage(err).slice(0, 300));
          throw new AiServiceError("ai_daily_quota");
        }
        // per-minute (or unclassified) — wait the API-provided delay, then retry once.
        if (minuteRetries >= MAX_MINUTE_RETRIES) {
          console.error("[aiRetry] per-minute quota still limited after retry:", rawMessage(err).slice(0, 300));
          throw new AiServiceError("ai_minute_quota", cls.retryDelayMs);
        }
        minuteRetries += 1;
        await sleep(Math.min(cls.retryDelayMs ?? 10000, MINUTE_RETRY_CAP_MS));
        continue;
      }

      // Transient 5xx / overloaded / malformed-JSON — short exponential backoff.
      if (isRetryableAiError(err) && fivexxAttempt < TRANSIENT_5XX_DELAYS_MS.length) {
        await sleep(TRANSIENT_5XX_DELAYS_MS[fivexxAttempt]!);
        fivexxAttempt += 1;
        continue;
      }

      if (isRetryableAiError(err)) {
        const code = classifyRetryableCode(err);
        console.error(`[aiRetry] transient Gemini error after retries (${code}):`, err);
        throw new AiServiceError(code);
      }
      throw err;
    }
  }
}

// A request timeout or transient network failure (as opposed to a quota/model error). The Gemini SDK
// surfaces these as a top-level `TypeError: fetch failed` whose `cause` carries the undici code, e.g.
// UND_ERR_HEADERS_TIMEOUT (our explicit request timeout fired), or a raw socket code like ECONNRESET.
export function isTimeoutOrNetworkError(error: unknown): boolean {
  const e = error as { code?: string; status?: number; cause?: { code?: string } };
  if (e?.status === 504 || e?.status === 408) return true; // Gateway / Request Timeout
  const codes = [e?.code, e?.cause?.code].filter(Boolean).map((c) => String(c).toUpperCase());
  if (codes.some((c) => c.includes("TIMEOUT") || c.includes("ECONNRESET") || c.includes("ETIMEDOUT") || c.includes("ECONNREFUSED") || c.includes("ENOTFOUND") || c.includes("EAI_AGAIN"))) {
    return true;
  }
  const msg = rawMessage(error).toLowerCase();
  // A 504 surfaces (status stripped by the SDK, like the 429) as "Retryable HTTP Error: Gateway
  // Timeout" — the model didn't answer within Google's gateway deadline (HIGH judge thinking triggered
  // this). Treat like a timeout: one quick retry, then the honest "took too long" message, not a 500.
  return (
    msg.includes("fetch failed") ||
    msg.includes("headers timeout") ||
    msg.includes("gateway timeout") ||
    msg.includes("deadline") ||
    msg.includes("socket hang up") ||
    msg.includes("network")
  );
}

export function isRetryableAiError(error: unknown) {
  // The model answered, but the shape was wrong (e.g. confidence: 90 instead of
  // 0.9) — parseAiResponse throws this instead of a raw ZodError specifically so
  // it can be retried here like any other transient AI hiccup.
  if (error instanceof AiFormatError) return true;

  const errorLike = error as {
    status?: number;
    code?: number;
    error?: { code?: number; status?: string; message?: string };
  };

  const statusCode = errorLike.status ?? errorLike.code ?? errorLike.error?.code;
  if (statusCode && new Set([429, 500, 502, 503, 504]).has(statusCode)) return true;

  const message = rawMessage(error).toLowerCase();
  return (
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("rate limit") ||
    message.includes("valid json") ||
    message.includes("try again later") ||
    // Catch-all safety net: with the SDK's internal retry disabled (attempts:1), ANY transient 5xx it
    // classifies as retryable arrives as a bare "Retryable HTTP Error: <reason>" with status stripped.
    // The specific reasons we care about are matched earlier (rate limit → isRateLimitError, gateway
    // timeout → isTimeoutOrNetworkError); this keeps every OTHER variant (500/502/…) from leaking as a 500.
    message.includes("retryable http error")
  );
}

// Split the exhausted-retry bucket into the SPECIFIC reason the user should see. Called only after the
// backoff ladder is spent, on an error isRetryableAiError already accepted — so this never has to
// re-decide "retryable?", only "which kind?". Order matters: a malformed-JSON slip ("valid json") is a
// bad response even if it rode in on a 5xx; a 503/overloaded is a self-healing overload; everything
// else (500/502, or a bare "Retryable HTTP Error" with the status stripped) is a generic upstream 5xx.
export function classifyRetryableCode(error: unknown): AiErrorCode {
  if (error instanceof AiFormatError) return "ai_bad_response";

  const e = error as { status?: number; code?: number; error?: { code?: number } };
  const status = e.status ?? e.code ?? e.error?.code;
  const msg = rawMessage(error).toLowerCase();
  if (msg.includes("valid json")) return "ai_bad_response";
  if (status === 503 || msg.includes("unavailable") || msg.includes("overloaded") || msg.includes("high demand")) {
    return "ai_overloaded";
  }
  return "ai_upstream";
}

// Collapse the various places an error message can hide into one string for matching/parsing.
// BUG FIX: the trailing `error instanceof Error ? error.message : ...` branch used to duplicate
// `e?.message` verbatim for every real Error/ApiError (its condition is always true whenever
// `e?.message` is already populated, since both read the exact same `.message` property) — e.g.
// "{json} {json}". That silently broke classifyRateLimit's structured-body extraction: the
// Gemini SDK's ApiError.message IS that JSON body (see tryParseErrorBody), and concatenating it
// with itself meant `JSON.parse` on the first-'{'-to-last-'}' slice always failed, so
// `retryDelayMs` could never be read from a real 429 (per-day/-minute `kind` still worked, only
// by luck, via a text-fallback substring match on the quotaId). The only case the trailing branch
// legitimately covers is a bare thrown string, which `e?.message` can't see — kept below.
function rawMessage(error: unknown): string {
  const e = error as { message?: string; error?: { message?: string; status?: string } };
  return [e?.message, e?.error?.message, e?.error?.status, typeof error === "string" ? error : undefined]
    .filter(Boolean)
    .join(" ");
}

// The Gemini SDK's ApiError.message is the JSON error body (`{"error":{...}}`), sometimes with a
// prefix/suffix. Extract and parse the JSON object; return null if it isn't parseable.
function tryParseErrorBody(raw: string): { error?: { details?: unknown[] } } | null {
  const start = raw.indexOf("{");
  if (start < 0) return null;
  const candidates = [raw.slice(start), raw.slice(start, raw.lastIndexOf("}") + 1)];
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      // try next candidate
    }
  }
  return null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
