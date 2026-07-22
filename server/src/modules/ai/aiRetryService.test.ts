// Unit tests for the pure error-classification helpers — no AI or DB calls.
// Run with the built-in Node test runner: `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isRetryableAiError, classifyRetryableCode } from "./aiRetryService.js";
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
