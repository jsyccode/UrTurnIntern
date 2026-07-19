// Unit tests for the pure pacing helpers — no DB or AI calls. Run with the
// built-in Node test runner: `npm test`.
//
// isCrossProcessPacingEnabled mutates real module-level state (there's no
// reset hook), so its test must run after the computeSpacingWait tests below,
// not before — node:test runs a file's tests in declaration order.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  computeSpacingWait,
  enableCrossProcessPacing,
  isCrossProcessPacingEnabled,
} from "./aiGateway.js";

describe("computeSpacingWait", () => {
  test("returns 0 when there is no prior recorded call", () => {
    const result = computeSpacingWait(null, 6000, Date.now());
    assert.equal(result, 0);
  });

  test("returns the remaining spacing when the last call was recent", () => {
    const now = 1_000_000;
    const result = computeSpacingWait(now - 1000, 6000, now);
    assert.equal(result, 5000);
  });

  test("returns 0 when the last call is older than the spacing window", () => {
    const now = 1_000_000;
    const result = computeSpacingWait(now - 7000, 6000, now);
    assert.equal(result, 0);
  });

  test("returns 0 exactly at the spacing boundary", () => {
    const now = 1_000_000;
    const result = computeSpacingWait(now - 6000, 6000, now);
    assert.equal(result, 0);
  });
});

describe("cross-process pacing toggle", () => {
  test("is disabled by default", () => {
    assert.equal(isCrossProcessPacingEnabled(), false);
  });

  test("enableCrossProcessPacing flips it on", () => {
    enableCrossProcessPacing();
    assert.equal(isCrossProcessPacingEnabled(), true);
  });
});
