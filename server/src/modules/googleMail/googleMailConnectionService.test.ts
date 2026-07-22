// Unit tests for the pure manual-scan cooldown calculation — no DB calls.
// Run with the built-in Node test runner: `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { manualScanCooldownRemainingMs, MANUAL_SCAN_COOLDOWN_MS } from "./googleMailConnectionService.js";

describe("manualScanCooldownRemainingMs", () => {
  test("returns 0 when there is no prior scan recorded", () => {
    assert.equal(manualScanCooldownRemainingMs(null, Date.now()), 0);
  });

  test("returns the remaining wait when the last scan was recent", () => {
    const now = 1_000_000_000;
    const lastScannedAt = new Date(now - 60_000).toISOString(); // 1 minute ago
    assert.equal(
      manualScanCooldownRemainingMs(lastScannedAt, now),
      MANUAL_SCAN_COOLDOWN_MS - 60_000
    );
  });

  test("returns 0 once the cooldown window has fully elapsed", () => {
    const now = 1_000_000_000;
    const lastScannedAt = new Date(now - (MANUAL_SCAN_COOLDOWN_MS + 1000)).toISOString();
    assert.equal(manualScanCooldownRemainingMs(lastScannedAt, now), 0);
  });

  test("returns 0 exactly at the cooldown boundary", () => {
    const now = 1_000_000_000;
    const lastScannedAt = new Date(now - MANUAL_SCAN_COOLDOWN_MS).toISOString();
    assert.equal(manualScanCooldownRemainingMs(lastScannedAt, now), 0);
  });
});
