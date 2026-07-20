import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { selectUnseenMessages } from "./scanSelection.js";

describe("selectUnseenMessages", () => {
  test("returns all candidates when nothing has been seen", () => {
    const result = selectUnseenMessages(["a", "b", "c"], new Set());
    assert.deepEqual(result, ["a", "b", "c"]);
  });

  test("returns an empty array when there are no candidates", () => {
    const result = selectUnseenMessages([], new Set(["a"]));
    assert.deepEqual(result, []);
  });

  test("stops at the first already-seen id", () => {
    const result = selectUnseenMessages(["a", "b", "c"], new Set(["b"]));
    assert.deepEqual(result, ["a"]);
  });

  test("returns an empty array when the newest candidate was already seen", () => {
    const result = selectUnseenMessages(["a", "b", "c"], new Set(["a"]));
    assert.deepEqual(result, []);
  });

  test("returns everything when the seen id does not appear in the candidate list", () => {
    const result = selectUnseenMessages(["a", "b", "c"], new Set(["z"]));
    assert.deepEqual(result, ["a", "b", "c"]);
  });

  test("does not stop early on a seen id that appears after an unseen one further back", () => {
    // Guards the "stop at the FIRST seen id" contract specifically: an older
    // seen id sitting behind a newer unseen one must not affect the newer one.
    const result = selectUnseenMessages(["a", "b", "c"], new Set(["c"]));
    assert.deepEqual(result, ["a", "b"]);
  });
});
