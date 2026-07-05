// ─── AI call retry + quota classification ────────────────────────────────────
// Wraps every Gemini call. Distinguishes the two very different 429s the free tier throws:
//   • per-DAY exhaustion (or a retired model reporting `limit: 0`) — hopeless until the quota
//     resets at midnight Pacific, so we FAIL FAST with a clear message instead of stalling.
//   • per-MINUTE burst — recovers in seconds, so we wait the API-provided `retryDelay` and retry.
// Transient 5xx / "overloaded" / malformed-JSON errors keep a short exponential backoff.

// Up to 3 retries for transient 5xx / "high demand" (503) / malformed JSON. The longer tail (≈23s
// total) rides out short Gemini demand spikes so they don't surface to the user; capped so a busy
// call doesn't hold the serialized AI queue too long.
const TRANSIENT_5XX_DELAYS_MS = [2000, 6000, 15000];
const MAX_MINUTE_RETRIES = 1; // one wait-and-retry for a per-minute limit
const MINUTE_RETRY_CAP_MS = 20000; // never wait longer than this on a per-minute retry
const MAX_TIMEOUT_RETRIES = 1; // one quick retry for a request timeout / network stall
const TIMEOUT_RETRY_DELAY_MS = 1000;

/**
 * Thrown when a request cannot proceed against the free-tier quota. `kind` lets callers/UI branch:
 *  - "daily"  → today's per-model request cap is spent (or the model has no free allowance).
 *  - "minute" → the per-minute burst limit was hit and a short retry still failed.
 */
export class AiQuotaError extends Error {
  readonly kind: "daily" | "minute";
  readonly retryAfterMs: number | undefined;
  constructor(kind: "daily" | "minute", retryAfterMs?: number) {
    super(
      kind === "daily"
        ? "You've reached today's free AI limit. It resets at midnight Pacific — please try again tomorrow."
        : "The AI is busy right now (per-minute limit). Wait a few seconds and try again."
    );
    this.name = "AiQuotaError";
    this.kind = kind;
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
  // or the whole rate-limit path (classify → wait → retry → AiQuotaError) is bypassed and a recoverable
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
      // A preflight/marked quota error (from the gateway) is terminal — never retry it.
      if (err instanceof AiQuotaError) throw err;

      // A request timeout / network stall: the call never returned a usable response (not a quota or
      // model error). Retry once quickly to clear a blip, then fail with a clear, honest message
      // instead of surfacing a raw undici "fetch failed" / hanging.
      if (isTimeoutOrNetworkError(err)) {
        if (timeoutRetries >= MAX_TIMEOUT_RETRIES) {
          console.error("[aiRetry] AI request timed out / network error after retry:", rawMessage(err).slice(0, 300));
          throw new Error("The AI took too long to respond. Please try again in a moment.");
        }
        timeoutRetries += 1;
        await sleep(TIMEOUT_RETRY_DELAY_MS);
        continue;
      }

      if (isRateLimitError(err)) {
        const cls = classifyRateLimit(err);
        if (cls.kind === "perDay") {
          console.error("[aiRetry] daily free-tier quota exhausted:", rawMessage(err).slice(0, 300));
          throw new AiQuotaError("daily");
        }
        // per-minute (or unclassified) — wait the API-provided delay, then retry once.
        if (minuteRetries >= MAX_MINUTE_RETRIES) {
          console.error("[aiRetry] per-minute quota still limited after retry:", rawMessage(err).slice(0, 300));
          throw new AiQuotaError("minute", cls.retryDelayMs);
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
        console.error("[aiRetry] transient Gemini error after retries:", err);
        throw new Error("AI service is temporarily busy. Please try again in a minute.");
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

function isRetryableAiError(error: unknown) {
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

// Collapse the various places an error message can hide into one string for matching/parsing.
function rawMessage(error: unknown): string {
  const e = error as { message?: string; error?: { message?: string; status?: string } };
  return [
    e?.message,
    e?.error?.message,
    e?.error?.status,
    error instanceof Error ? error.message : typeof error === "string" ? error : undefined,
  ]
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
