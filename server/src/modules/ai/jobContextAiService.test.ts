import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deriveSignalListsFromRequirements, backfillMissingMustHaves } from "./jobContextAiService.js";
import type { AtomicRequirement, JobContext, JobSignal } from "../jobContexts/jobContextTypes.js";

// Unit tests for the pure chip-list derivation (no AI or DB calls).
// Run with the built-in Node test runner: `npm test`.

function req(overrides: Partial<AtomicRequirement> & Pick<AtomicRequirement, "label" | "tier">): AtomicRequirement {
  return {
    importance: "high",
    category: "technical",
    evidenceQuote: "",
    confidence: 0.9,
    ...overrides,
  };
}

describe("deriveSignalListsFromRequirements", () => {
  it("sorts must-tier items into requiredSkills and preferred-tier items into preferredSkills", () => {
    const { requiredSkills, preferredSkills } = deriveSignalListsFromRequirements([
      req({ label: "Java", tier: "must" }),
      req({ label: "Docker", tier: "preferred" }),
      req({ label: "MySQL", tier: "must" }),
    ]);
    assert.deepEqual(requiredSkills.map((s) => s.label), ["Java", "MySQL"]);
    assert.deepEqual(preferredSkills.map((s) => s.label), ["Docker"]);
  });

  it("carries label/category/importance across and renames evidenceQuote to evidence", () => {
    const { requiredSkills } = deriveSignalListsFromRequirements([
      req({
        label: "Distributed systems",
        tier: "must",
        category: "domain",
        importance: "medium",
        evidenceQuote: "experience with distributed systems",
      }),
    ]);
    assert.deepEqual(requiredSkills, [
      {
        label: "Distributed systems",
        category: "domain",
        importance: "medium",
        evidence: "experience with distributed systems",
      },
    ]);
  });

  it("keeps every must-tier item as its own chip, including alternatives sharing an alternativeGroup", () => {
    const { requiredSkills } = deriveSignalListsFromRequirements([
      req({ label: "Degree in Computer Science", tier: "must", category: "qualification", alternativeGroup: "degree-field" }),
      req({ label: "Degree in Software Engineering", tier: "must", category: "qualification", alternativeGroup: "degree-field" }),
    ]);
    assert.deepEqual(requiredSkills.map((s) => s.label), [
      "Degree in Computer Science",
      "Degree in Software Engineering",
    ]);
  });

  it("carries isEligibility through when present, and omits it when absent", () => {
    const { requiredSkills } = deriveSignalListsFromRequirements([
      req({ label: "Full-time internship commitment", tier: "must", category: "other", isEligibility: true }),
      req({ label: "Java", tier: "must" }),
    ]);
    assert.equal(requiredSkills[0].isEligibility, true);
    assert.equal("isEligibility" in requiredSkills[1], false);
  });

  it("returns empty lists for an empty requirements array", () => {
    assert.deepEqual(deriveSignalListsFromRequirements([]), { requiredSkills: [], preferredSkills: [] });
  });
});

function signal(overrides: Partial<JobSignal> & Pick<JobSignal, "label">): JobSignal {
  return { category: "technical", importance: "high", evidence: "", ...overrides };
}

function ctx(overrides: Partial<JobContext> = {}): JobContext {
  return {
    requirements: [],
    roleSummary: "",
    roleCategory: "unknown",
    seniority: "unknown",
    requiredSkills: [],
    preferredSkills: [],
    technicalKeywords: [],
    analyticsClassification: { roleCategory: "Other", industry: "Unknown", confidence: 0, reason: "" },
    confidence: 0,
    warnings: [],
    ...overrides,
  };
}

describe("backfillMissingMustHaves", () => {
  it("is a no-op when the atomic requirements list is empty (fallback scoring path is left alone)", () => {
    const context = ctx({
      requirements: [],
      requiredSkills: [signal({ label: "Python" })],
    });
    backfillMissingMustHaves(context, "job text");
    assert.deepEqual(context.requirements, []);
    assert.deepEqual(context.warnings, []);
  });

  it("backfills a requiredSkills entry the atomic extractor dropped", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      requiredSkills: [signal({ label: "Java" }), signal({ label: "Python", evidence: "Python" })],
    });
    backfillMissingMustHaves(context, "must know Python well");
    const labels = context.requirements!.map((r) => r.label);
    assert.deepEqual(labels, ["Java", "Python"]);
    assert.equal(context.requirements![1]!.tier, "must");
    assert.equal(context.warnings.length, 1);
    assert.match(context.warnings[0]!, /Backfilled 1 requirement/);
  });

  it("promotes a checklist must-have that the extractor only kept as preferred", () => {
    const context = ctx({
      requirements: [req({ label: "Docker", tier: "preferred" })],
      requiredSkills: [signal({ label: "Docker" })],
    });
    backfillMissingMustHaves(context, "job text");
    // Existing preferred item is left alone; a NEW must-tier atomic is added for the same label.
    const docker = context.requirements!.filter((r) => r.label === "Docker");
    assert.equal(docker.length, 2);
    assert.ok(docker.some((r) => r.tier === "must"));
    assert.ok(docker.some((r) => r.tier === "preferred"));
  });

  it("backfills a genuinely missing preferredSkills entry at preferred tier", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      preferredSkills: [signal({ label: "Kubernetes" })],
    });
    backfillMissingMustHaves(context, "job text");
    const kube = context.requirements!.find((r) => r.label === "Kubernetes");
    assert.ok(kube);
    assert.equal(kube!.tier, "preferred");
  });

  it("does not backfill a preferred skill already covered by an existing requirement of either tier", () => {
    const context = ctx({
      requirements: [req({ label: "Kubernetes", tier: "must" })],
      preferredSkills: [signal({ label: "Kubernetes" })],
    });
    backfillMissingMustHaves(context, "job text");
    assert.equal(context.requirements!.length, 1);
    assert.equal(context.warnings.length, 0);
  });

  it("keeps a verbatim evidence quote only when it is actually present in the source text", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      requiredSkills: [signal({ label: "Python", evidence: "strong Python skills" })],
    });
    backfillMissingMustHaves(context, "Looking for strong Python skills in this role.");
    const python = context.requirements!.find((r) => r.label === "Python");
    assert.equal(python!.evidenceQuote, "strong Python skills");
  });

  it("uses an empty evidence quote when the signal's evidence is not verbatim in the source text", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      requiredSkills: [signal({ label: "Python", evidence: "hallucinated evidence" })],
    });
    backfillMissingMustHaves(context, "This job text never mentions that phrase.");
    const python = context.requirements!.find((r) => r.label === "Python");
    assert.equal(python!.evidenceQuote, "");
  });

  it("skips a signal whose canonical label is empty", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      requiredSkills: [signal({ label: "   " })],
    });
    backfillMissingMustHaves(context, "job text");
    assert.equal(context.requirements!.length, 1);
    assert.equal(context.warnings.length, 0);
  });

  it("pluralizes the warning message when backfilling more than one requirement", () => {
    const context = ctx({
      requirements: [req({ label: "Java", tier: "must" })],
      requiredSkills: [signal({ label: "Java" }), signal({ label: "Python" }), signal({ label: "Go" })],
    });
    backfillMissingMustHaves(context, "job text");
    assert.match(context.warnings[0]!, /Backfilled 2 requirements/);
  });
});
