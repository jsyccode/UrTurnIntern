// Unit tests for the pure, network-free parts of the tailoring chat assistant —
// previously UNTESTED despite being real logic with edge cases (grouping,
// placeholder detection, the dropped-weak-spot backstop). No Gemini calls.
// Run with the built-in Node test runner: `npm test`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  groupTargetsByEvidence,
  buildWeakSpotBlock,
  hasPlaceholder,
  appendDroppedWeakSpotQuestions,
  type TailorTarget,
  type TailorSuggestion,
} from "./tailorChatService.js";

function target(overrides: Partial<TailorTarget> & Pick<TailorTarget, "label">): TailorTarget {
  return { evidence: "", reason: "", state: "missing", ...overrides };
}

describe("groupTargetsByEvidence", () => {
  it("groups targets that cite the same evidence line", () => {
    const { grouped, ungrounded } = groupTargetsByEvidence([
      target({ label: "Microservices", evidence: "Built an N-tier backend" }),
      target({ label: "Distributed systems", evidence: "Built an N-tier backend" }),
    ]);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0]!.targets.length, 2);
    assert.equal(ungrounded.length, 0);
  });

  it("keeps targets citing different evidence in separate groups", () => {
    const { grouped } = groupTargetsByEvidence([
      target({ label: "Docker", evidence: "Containerised the app with Docker" }),
      target({ label: "Databases", evidence: "Built a REST API with FastAPI" }),
    ]);
    assert.equal(grouped.length, 2);
  });

  it("groups evidence lines that differ only in punctuation/case/whitespace", () => {
    const { grouped } = groupTargetsByEvidence([
      target({ label: "A", evidence: "Built with React and Node" }),
      target({ label: "B", evidence: "  built WITH react, and node!  " }),
    ]);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0]!.targets.length, 2);
  });

  it("routes a target with no evidence line to the ungrounded bucket", () => {
    const { grouped, ungrounded } = groupTargetsByEvidence([target({ label: "Kubernetes", evidence: "" })]);
    assert.equal(grouped.length, 0);
    assert.equal(ungrounded.length, 1);
    assert.equal(ungrounded[0]!.label, "Kubernetes");
  });

  it("returns empty grouped/ungrounded for an empty input", () => {
    const { grouped, ungrounded } = groupTargetsByEvidence([]);
    assert.deepEqual(grouped, []);
    assert.deepEqual(ungrounded, []);
  });
});

describe("buildWeakSpotBlock", () => {
  it("returns an empty string when there are no targets", () => {
    assert.equal(buildWeakSpotBlock([], true), "");
  });

  it("includes every grouped requirement's label in the block", () => {
    const block = buildWeakSpotBlock(
      [
        target({ label: "Microservices", evidence: "Built an N-tier backend", reason: "no mechanism named" }),
        target({ label: "Distributed systems", evidence: "Built an N-tier backend" }),
      ],
      true
    );
    assert.match(block, /Microservices/);
    assert.match(block, /Distributed systems/);
    assert.match(block, /Built an N-tier backend/);
  });

  it("lists an ungrounded target under the NOT YET SHOWN section", () => {
    const block = buildWeakSpotBlock([target({ label: "Kubernetes", evidence: "", reason: "not on résumé" })], true);
    assert.match(block, /NOT YET SHOWN ANYWHERE/);
    assert.match(block, /Kubernetes/);
  });

  it("uses the entry-section fix mechanic when isEntrySection is true", () => {
    const block = buildWeakSpotBlock([target({ label: "Docker", evidence: "some bullet" })], true);
    assert.match(block, /REWRITE the exact line it cites/);
  });

  it("uses the non-entry fix mechanic when isEntrySection is false", () => {
    const block = buildWeakSpotBlock([target({ label: "Docker", evidence: "some bullet" })], false);
    assert.match(block, /surface the relevant truthful evidence/);
  });
});

describe("hasPlaceholder", () => {
  it("detects a square-bracket placeholder with letters inside", () => {
    assert.equal(hasPlaceholder("Used [Database Name] to store data"), true);
  });

  it("detects a mustache-style placeholder", () => {
    assert.equal(hasPlaceholder("Used {{tool}} for the pipeline"), true);
  });

  it("does not flag ordinary parentheses", () => {
    assert.equal(hasPlaceholder("Built APIs (Python, React)"), false);
  });

  it("does not flag an angle-bracket comparison", () => {
    assert.equal(hasPlaceholder("Reduced latency to <50ms"), false);
  });

  it("does not flag a bracket with no letters inside", () => {
    assert.equal(hasPlaceholder("Array indices [0] and [1]"), false);
  });

  it("returns false for ordinary text with no brackets", () => {
    assert.equal(hasPlaceholder("Built a scalable backend with Node.js"), false);
  });
});

describe("appendDroppedWeakSpotQuestions", () => {
  it("returns the reply unchanged when every target is named in the reply", () => {
    const reply = "Let's talk about Docker and how it's used.";
    const out = appendDroppedWeakSpotQuestions(reply, [target({ label: "Docker" })], []);
    assert.equal(out, reply);
  });

  it("returns the reply unchanged when a target is woven into a suggestion", () => {
    const suggestions: TailorSuggestion[] = [{ text: "Used Docker to containerise the app" }];
    const out = appendDroppedWeakSpotQuestions("Here's an update.", [target({ label: "Docker" })], suggestions);
    assert.equal(out, "Here's an update.");
  });

  it("returns the reply unchanged when a target's exact evidence line was rewritten", () => {
    const suggestions: TailorSuggestion[] = [
      { text: "Rewrote it", replaces: "Built an N-tier backend" },
    ];
    const out = appendDroppedWeakSpotQuestions(
      "Done.",
      [target({ label: "Microservices", evidence: "Built an N-tier backend" })],
      suggestions
    );
    assert.equal(out, "Done.");
  });

  it("appends a self-labelling question for a target neither named nor lifted", () => {
    const out = appendDroppedWeakSpotQuestions(
      "Here's my reply.",
      [target({ label: "Kubernetes", evidence: "Deployed with Docker" })],
      []
    );
    assert.match(out, /Here's my reply\./);
    assert.match(out, /Kubernetes/);
    assert.match(out, /I also need to check these before I can lift them/);
  });

  it("appends one question per dropped target, skipping ones already addressed", () => {
    const out = appendDroppedWeakSpotQuestions(
      "Some reply mentioning Docker only.",
      [target({ label: "Docker" }), target({ label: "Kubernetes" })],
      []
    );
    // Docker was named in the reply, so only Kubernetes should trigger a question.
    const questionCount = (out.match(/^•/gm) ?? []).length;
    assert.equal(questionCount, 1);
    assert.match(out, /Kubernetes/);
  });

  it("ignores targets with a blank label", () => {
    const reply = "Nothing to add.";
    const out = appendDroppedWeakSpotQuestions(reply, [target({ label: "   " })], []);
    assert.equal(out, reply);
  });

  it("returns the reply unchanged when there are no targets at all", () => {
    assert.equal(appendDroppedWeakSpotQuestions("Reply text", [], []), "Reply text");
  });
});
