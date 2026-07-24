// Unit tests for the pure error-classification helpers — no AI or DB calls.
// Run with the built-in Node test runner: `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  isRetryableAiError,
  classifyRetryableCode,
  isRateLimitError,
  classifyRateLimit,
  isTimeoutOrNetworkError,
  withAiRetry,
  AiServiceError,
} from "./aiRetryService.js";
import { AiFormatError } from "./aiJsonService.js";

describe("isRetryableAiError", () => {
  test("treats an AiFormatError (wrong-shaped model response) as retryable", () => {
    assert.equal(isRetryableAiError(new AiFormatError("email classification")), true);
  });

  test("still treats a transient 5xx status as retryable", () => {
    assert.equal(isRetryableAiError({ status: 503 }), true);
  });

  test("does not treat an unrelated error as retryable", () => {
    assert.equal(isRetryableAiError(new Error("some unrelated bug")), false);
  });
});

describe("classifyRetryableCode", () => {
  test("classifies an AiFormatError as ai_bad_response, not the generic ai_upstream fallback", () => {
    assert.equal(classifyRetryableCode(new AiFormatError("email classification")), "ai_bad_response");
  });

  test("still classifies malformed JSON messages as ai_bad_response", () => {
    assert.equal(classifyRetryableCode(new Error("AI did not return valid JSON")), "ai_bad_response");
  });

  test("still classifies a generic 502 as ai_upstream", () => {
    assert.equal(classifyRetryableCode({ status: 502 }), "ai_upstream");
  });
});

describe("isRateLimitError", () => {
  test("detects a numeric 429 status", () => {
    assert.equal(isRateLimitError({ status: 429 }), true);
  });

  test("detects 429 nested under error.code", () => {
    assert.equal(isRateLimitError({ error: { code: 429 } }), true);
  });

  test("detects the SDK's bare 'Too Many Requests' message with status stripped", () => {
    assert.equal(isRateLimitError(new Error("Retryable HTTP Error: Too Many Requests")), true);
  });

  test("detects 'quota' and 'resource_exhausted' phrasing", () => {
    assert.equal(isRateLimitError(new Error("RESOURCE_EXHAUSTED: quota exceeded")), true);
  });

  test("detects a bare '429' substring in the message", () => {
    assert.equal(isRateLimitError(new Error("request failed with 429")), true);
  });

  test("returns false for an unrelated error", () => {
    assert.equal(isRateLimitError(new Error("some unrelated bug")), false);
  });

  test("returns false for a 500 with no rate-limit phrasing", () => {
    assert.equal(isRateLimitError({ status: 500 }), false);
  });
});

describe("classifyRateLimit", () => {
  test("classifies a structured perDay violation from the error body", () => {
    const body = JSON.stringify({
      error: {
        details: [{ violations: [{ quotaId: "GenerateContentPerDayPerProjectPerModel" }] }],
      },
    });
    assert.equal(classifyRateLimit(new Error(body)).kind, "perDay");
  });

  test("classifies a structured perMinute violation and extracts retryDelay", () => {
    const body = JSON.stringify({
      error: {
        details: [
          {
            retryDelay: "7.05s",
            violations: [{ quotaId: "GenerateContentPerMinutePerProjectPerModel" }],
          },
        ],
      },
    });
    const result = classifyRateLimit(new Error(body));
    assert.equal(result.kind, "perMinute");
    assert.equal(result.retryDelayMs, 7050);
  });

  test("a per-day signal wins even alongside a per-minute one in the same error", () => {
    const body = JSON.stringify({
      error: {
        details: [
          {
            violations: [
              { quotaId: "GenerateContentPerMinutePerProjectPerModel" },
              { quotaId: "GenerateContentPerDayPerProjectPerModel" },
            ],
          },
        ],
      },
    });
    assert.equal(classifyRateLimit(new Error(body)).kind, "perDay");
  });

  test("falls back to text scanning ('per day') when there is no structured body", () => {
    assert.equal(classifyRateLimit(new Error("You exceeded your current per day quota")).kind, "perDay");
  });

  test("falls back to text scanning ('per minute') when there is no structured body", () => {
    assert.equal(classifyRateLimit(new Error("You exceeded your current per minute quota")).kind, "perMinute");
  });

  test("a zero allowance ('limit: 0') classifies as perDay (retired/disabled model)", () => {
    assert.equal(classifyRateLimit(new Error("quota limit: 0 for this model")).kind, "perDay");
  });

  test("returns 'unknown' when nothing in the error identifies a specific limit", () => {
    assert.equal(classifyRateLimit(new Error("Too Many Requests")).kind, "unknown");
  });

  test("returns no retryDelayMs when the body carries none", () => {
    assert.equal(classifyRateLimit(new Error("Too Many Requests")).retryDelayMs, undefined);
  });
});

describe("isTimeoutOrNetworkError", () => {
  test("detects a 504 status", () => {
    assert.equal(isTimeoutOrNetworkError({ status: 504 }), true);
  });

  test("detects a 408 status", () => {
    assert.equal(isTimeoutOrNetworkError({ status: 408 }), true);
  });

  test("detects an UND_ERR_HEADERS_TIMEOUT cause code", () => {
    assert.equal(isTimeoutOrNetworkError({ cause: { code: "UND_ERR_HEADERS_TIMEOUT" } }), true);
  });

  test("detects a top-level ECONNRESET code", () => {
    assert.equal(isTimeoutOrNetworkError({ code: "ECONNRESET" }), true);
  });

  test("detects the message-based 'fetch failed' fallback", () => {
    assert.equal(isTimeoutOrNetworkError(new Error("TypeError: fetch failed")), true);
  });

  test("detects the SDK's bare 'Gateway Timeout' message", () => {
    assert.equal(isTimeoutOrNetworkError(new Error("Retryable HTTP Error: Gateway Timeout")), true);
  });

  test("detects 'socket hang up'", () => {
    assert.equal(isTimeoutOrNetworkError(new Error("socket hang up")), true);
  });

  test("returns false for an unrelated error", () => {
    assert.equal(isTimeoutOrNetworkError(new Error("some unrelated bug")), false);
  });

  test("returns false for a plain 500 status with no timeout signal", () => {
    assert.equal(isTimeoutOrNetworkError({ status: 500 }), false);
  });
});

describe("withAiRetry", () => {
  test("returns the operation's result on the first try when it succeeds", async () => {
    const result = await withAiRetry(async () => "ok");
    assert.equal(result, "ok");
  });

  test("passes an already-classified AiServiceError straight through without retrying", async () => {
    let calls = 0;
    const original = new AiServiceError("ai_bad_response");
    await assert.rejects(
      withAiRetry(async () => {
        calls += 1;
        throw original;
      }),
      (err) => err === original
    );
    assert.equal(calls, 1);
  });

  test("fails fast (no retry) on a per-day quota error", async () => {
    let calls = 0;
    await assert.rejects(
      withAiRetry(async () => {
        calls += 1;
        throw new Error("RESOURCE_EXHAUSTED: quota limit: 0 per day");
      }),
      (err) => err instanceof AiServiceError && err.code === "ai_daily_quota"
    );
    assert.equal(calls, 1);
  });

  test("retries once on a per-minute quota error (using the API-provided delay) and succeeds", async () => {
    let calls = 0;
    const result = await withAiRetry(async () => {
      calls += 1;
      if (calls === 1) {
        const body = JSON.stringify({
          error: {
            code: 429,
            details: [
              { retryDelay: "0.01s", violations: [{ quotaId: "GenerateContentPerMinutePerProjectPerModel" }] },
            ],
          },
        });
        throw new Error(body);
      }
      return "recovered";
    });
    assert.equal(result, "recovered");
    assert.equal(calls, 2);
  });

  test("throws ai_minute_quota after the single per-minute retry is exhausted", async () => {
    let calls = 0;
    const body = JSON.stringify({
      error: {
        code: 429,
        details: [
          { retryDelay: "0.01s", violations: [{ quotaId: "GenerateContentPerMinutePerProjectPerModel" }] },
        ],
      },
    });
    await assert.rejects(
      withAiRetry(async () => {
        calls += 1;
        throw new Error(body);
      }),
      (err) => err instanceof AiServiceError && err.code === "ai_minute_quota" && err.retryAfterMs === 10
    );
    assert.equal(calls, 2); // initial attempt + one retry, then gives up
  });

  test("retries once on a timeout/network error and succeeds", async () => {
    let calls = 0;
    const result = await withAiRetry(async () => {
      calls += 1;
      if (calls === 1) throw new Error("TypeError: fetch failed");
      return "recovered";
    });
    assert.equal(result, "recovered");
    assert.equal(calls, 2);
  });

  test("throws ai_timeout after the single timeout retry is exhausted", async () => {
    let calls = 0;
    await assert.rejects(
      withAiRetry(async () => {
        calls += 1;
        throw new Error("TypeError: fetch failed");
      }),
      (err) => err instanceof AiServiceError && err.code === "ai_timeout"
    );
    assert.equal(calls, 2);
  });

  test("rethrows a completely unrelated error unchanged, with no retry", async () => {
    let calls = 0;
    const original = new Error("some unrelated bug");
    await assert.rejects(
      withAiRetry(async () => {
        calls += 1;
        throw original;
      }),
      (err) => err === original
    );
    assert.equal(calls, 1);
  });
});
