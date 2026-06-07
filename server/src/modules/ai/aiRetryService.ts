const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAYS_MS = [800, 1800, 3200];

export async function withAiRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt === RETRY_DELAYS_MS.length || !isRetryableAiError(err)) break;
      await sleep(RETRY_DELAYS_MS[attempt]!);
    }
  }

  if (isRetryableAiError(lastError)) {
    throw new Error("AI service is temporarily busy. Please try again in a minute.");
  }

  throw lastError;
}

function isRetryableAiError(error: unknown) {
  const errorLike = error as {
    status?: number;
    code?: number;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };

  const statusCode = errorLike.status ?? errorLike.code ?? errorLike.error?.code;
  if (statusCode && RETRYABLE_STATUS_CODES.has(statusCode)) return true;

  const message = [
    errorLike.message,
    errorLike.error?.status,
    errorLike.error?.message,
    error instanceof Error ? error.message : undefined,
    typeof error === "string" ? error : undefined,
  ].filter(Boolean).join(" ").toLowerCase();

  return (
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("overloaded") ||
    message.includes("rate limit") ||
    message.includes("valid json") ||
    message.includes("try again later")
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
