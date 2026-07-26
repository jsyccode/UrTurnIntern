// Unit tests for the user truth-ledger wire conversion — previously untested.
// Pure, no DB calls. Run with the built-in Node test runner: `npm test`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ledgerToMap, ledgerSchema } from "./matchLedgerService.js";

describe("ledgerToMap", () => {
  it("converts a wire array into a Map keyed by reqKey", () => {
    const map = ledgerToMap([
      { reqKey: "python", verdict: "accepted" },
      { reqKey: "docker", verdict: "rejected", snippet: "used it in project X" },
    ]);
    assert.equal(map.size, 2);
    assert.deepEqual(map.get("python"), { verdict: "accepted", snippet: undefined });
    assert.deepEqual(map.get("docker"), { verdict: "rejected", snippet: "used it in project X" });
  });

  it("returns an empty Map for an empty array", () => {
    const map = ledgerToMap([]);
    assert.equal(map.size, 0);
  });

  it("last write wins when the same reqKey appears twice", () => {
    const map = ledgerToMap([
      { reqKey: "python", verdict: "accepted" },
      { reqKey: "python", verdict: "rejected" },
    ]);
    assert.equal(map.size, 1);
    assert.equal(map.get("python")!.verdict, "rejected");
  });
});

describe("ledgerSchema", () => {
  it("accepts a valid ledger entry array", () => {
    const result = ledgerSchema.safeParse([{ reqKey: "python", verdict: "accepted" }]);
    assert.equal(result.success, true);
  });

  it("rejects an entry with an empty reqKey", () => {
    const result = ledgerSchema.safeParse([{ reqKey: "", verdict: "accepted" }]);
    assert.equal(result.success, false);
  });

  it("rejects an entry with an invalid verdict", () => {
    const result = ledgerSchema.safeParse([{ reqKey: "python", verdict: "maybe" }]);
    assert.equal(result.success, false);
  });

  it("accepts an entry with no snippet (optional)", () => {
    const result = ledgerSchema.safeParse([{ reqKey: "python", verdict: "accepted" }]);
    assert.equal(result.success, true);
  });
});
