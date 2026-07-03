import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_INTERVIEW_MS,
  findOverlaps,
  intervalsOverlap,
  resolveEnd,
} from "./conflictUtils.js";

// Unit tests for the pure conflict helpers — no DB or Google calls.
// Run with the built-in Node test runner: `npm test`.

describe("intervalsOverlap", () => {
  it("detects partially overlapping windows", () => {
    assert.equal(
      intervalsOverlap(
        "2026-07-01T02:00:00Z",
        "2026-07-01T03:00:00Z",
        "2026-07-01T02:30:00Z",
        "2026-07-01T03:30:00Z"
      ),
      true
    );
  });

  it("treats touching edges as NOT overlapping (back-to-back is fine)", () => {
    assert.equal(
      intervalsOverlap(
        "2026-07-01T02:00:00Z",
        "2026-07-01T03:00:00Z",
        "2026-07-01T03:00:00Z",
        "2026-07-01T04:00:00Z"
      ),
      false
    );
  });

  it("returns false for fully separate windows", () => {
    assert.equal(
      intervalsOverlap(
        "2026-07-01T02:00:00Z",
        "2026-07-01T03:00:00Z",
        "2026-07-01T05:00:00Z",
        "2026-07-01T06:00:00Z"
      ),
      false
    );
  });

  it("detects one window fully containing another", () => {
    assert.equal(
      intervalsOverlap(
        "2026-07-01T01:00:00Z",
        "2026-07-01T05:00:00Z",
        "2026-07-01T02:00:00Z",
        "2026-07-01T03:00:00Z"
      ),
      true
    );
  });
});

describe("resolveEnd", () => {
  it("returns the given end when present", () => {
    assert.equal(
      resolveEnd("2026-07-01T02:00:00Z", "2026-07-01T04:00:00Z"),
      "2026-07-01T04:00:00Z"
    );
  });

  it("defaults to start + 1 hour when end is null", () => {
    const start = "2026-07-01T02:00:00.000Z";
    const end = resolveEnd(start, null);
    assert.equal(
      new Date(end).getTime() - new Date(start).getTime(),
      DEFAULT_INTERVIEW_MS
    );
  });
});

describe("findOverlaps", () => {
  const intervals = [
    { id: "a", start: "2026-07-01T02:00:00Z", end: "2026-07-01T03:00:00Z" },
    { id: "b", start: "2026-07-01T09:00:00Z", end: "2026-07-01T10:00:00Z" },
  ];

  it("returns only the intervals overlapping the proposed window", () => {
    const hits = findOverlaps("2026-07-01T02:30:00Z", "2026-07-01T02:45:00Z", intervals);
    assert.deepEqual(hits.map((i) => i.id), ["a"]);
  });

  it("returns an empty array when nothing overlaps", () => {
    const hits = findOverlaps("2026-07-01T12:00:00Z", "2026-07-01T13:00:00Z", intervals);
    assert.deepEqual(hits, []);
  });
});
