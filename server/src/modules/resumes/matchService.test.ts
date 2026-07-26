// Unit tests for JD requirement compilation — previously UNTESTED despite being
// the core logic that turns a parsed JobContext into the Requirement[] the LLM
// judge scores against (llmMatchService.test.ts covers the judge/scoring side but
// imports types from here without exercising compileRequirements itself).
// Pure, no AI or DB calls. Run with the built-in Node test runner: `npm test`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compileRequirements,
  extractEligibilityChecks,
  isExperienceDuration,
  evidenceQuoteIsSupported,
  classifyRequirementEligibility,
  coalesceDegreeAlternatives,
  type Requirement,
} from "./matchService.js";
import type { AtomicRequirement, JobContext, JobSignal } from "../jobContexts/jobContextTypes.js";

function signal(overrides: Partial<JobSignal> & Pick<JobSignal, "label">): JobSignal {
  return { category: "technical", importance: "high", evidence: "", ...overrides };
}

function atomic(overrides: Partial<AtomicRequirement> & Pick<AtomicRequirement, "label" | "tier">): AtomicRequirement {
  return { importance: "high", category: "technical", evidenceQuote: "", confidence: 0.9, ...overrides };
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

describe("isExperienceDuration", () => {
  it("treats a pure duration phrase as an experience duration", () => {
    assert.equal(isExperienceDuration("3+ years"), true);
    assert.equal(isExperienceDuration("5 years"), true);
    assert.equal(isExperienceDuration("3-5 years of experience"), true);
  });

  it("keeps a label that bundles a duration WITH a real skill", () => {
    assert.equal(isExperienceDuration("3+ years of Python"), false);
    assert.equal(isExperienceDuration("1 year of hands-on programming experience"), false);
  });

  it("returns false for a label with no duration phrase at all", () => {
    assert.equal(isExperienceDuration("Python"), false);
  });
});

describe("evidenceQuoteIsSupported", () => {
  it("returns true when sourceText is omitted (no-op)", () => {
    assert.equal(evidenceQuoteIsSupported("anything", undefined), true);
  });

  it("returns true when the evidence quote is empty", () => {
    assert.equal(evidenceQuoteIsSupported("", "some job text"), true);
  });

  it("returns true when the quote appears verbatim in the source", () => {
    assert.equal(evidenceQuoteIsSupported("Python", "Requires strong Python skills"), true);
  });

  it("is case-insensitive", () => {
    assert.equal(evidenceQuoteIsSupported("PYTHON", "requires strong python skills"), true);
  });

  it("tolerates smart quotes and en/em dashes differing from the source", () => {
    assert.equal(
      evidenceQuoteIsSupported("bachelor's degree - required", "Bachelor’s degree — required"),
      true
    );
  });

  it("tolerates whitespace differences", () => {
    assert.equal(evidenceQuoteIsSupported("data   structures", "Knowledge of data structures required"), true);
  });

  it("returns false for a fabricated quote not present in the source", () => {
    assert.equal(evidenceQuoteIsSupported("Kubernetes orchestration", "This job only mentions Docker"), false);
  });
});

describe("classifyRequirementEligibility", () => {
  it("routes a regex-detected eligibility clause regardless of category", () => {
    const family = classifyRequirementEligibility({
      label: "Work authorization",
      evidence: "Must be authorized to work in the US",
      category: "other",
    });
    assert.equal(family, "Work authorization");
  });

  it("never routes a technical requirement to eligibility, even if isEligibility is set", () => {
    const family = classifyRequirementEligibility({
      label: "Python",
      evidence: "",
      category: "technical",
      isEligibility: true,
    });
    assert.equal(family, null);
  });

  it("never routes a domain requirement to eligibility, even if isEligibility is set", () => {
    const family = classifyRequirementEligibility({
      label: "Distributed systems",
      evidence: "",
      category: "domain",
      isEligibility: true,
    });
    assert.equal(family, null);
  });

  it("never routes a qualification whose label is a degree, even if isEligibility is set", () => {
    const family = classifyRequirementEligibility({
      label: "Bachelor's in Computer Science",
      evidence: "",
      category: "qualification",
      isEligibility: true,
    });
    assert.equal(family, null);
  });

  it("routes a non-degree qualification tagged isEligibility (with no regex match) to 'Other eligibility'", () => {
    const family = classifyRequirementEligibility({
      label: "Some rare eligibility clause",
      evidence: "",
      category: "qualification",
      isEligibility: true,
    });
    assert.equal(family, "Other eligibility");
  });

  it("still routes an actual GPA cutoff qualification via the regex backstop", () => {
    const family = classifyRequirementEligibility({
      label: "Minimum GPA 3.0",
      evidence: "",
      category: "qualification",
    });
    assert.equal(family, "GPA cutoff");
  });

  it("returns null for an ordinary requirement with no eligibility signal", () => {
    const family = classifyRequirementEligibility({ label: "React", evidence: "", category: "technical" });
    assert.equal(family, null);
  });

  it("routes via the regex backstop even when the AI's isEligibility tag is absent", () => {
    const family = classifyRequirementEligibility({
      label: "Full-time internship commitment",
      evidence: "",
      category: "other",
      isEligibility: undefined,
    });
    // The regex family DOES match "commitment" phrasing, so this should still route —
    // confirming the regex backstop works independently of the AI tag.
    assert.equal(family, "Availability / commitment");
  });
});

describe("coalesceDegreeAlternatives", () => {
  it("assigns the shared degree group to every qualification requirement", () => {
    const reqs: Requirement[] = [
      { key: "a", label: "Degree in CS", importance: "high", weight: 1, origin: "required", category: "qualification", evidence: "" },
      { key: "b", label: "Degree in SE", importance: "high", weight: 1, origin: "required", category: "qualification", evidence: "" },
    ];
    const out = coalesceDegreeAlternatives(reqs);
    assert.equal(out[0]!.alternativeGroup, "degree");
    assert.equal(out[1]!.alternativeGroup, "degree");
  });

  it("leaves non-qualification requirements untouched", () => {
    const reqs: Requirement[] = [
      { key: "a", label: "Python", importance: "high", weight: 1, origin: "required", category: "technical", evidence: "" },
    ];
    const out = coalesceDegreeAlternatives(reqs);
    assert.equal(out[0]!.alternativeGroup, undefined);
  });
});

describe("compileRequirements", () => {
  it("compiles atomic requirements into Requirement[] with weight/importance derived", () => {
    const context = ctx({
      requirements: [atomic({ label: "Python", tier: "must", category: "technical" })],
    });
    const reqs = compileRequirements(context);
    assert.equal(reqs.length, 1);
    assert.equal(reqs[0]!.label, "Python");
    assert.equal(reqs[0]!.origin, "required");
    assert.equal(reqs[0]!.importance, "high");
    assert.ok(reqs[0]!.weight > 0);
  });

  it("de-dupes by canonical key, keeping the higher-weight entry", () => {
    const context = ctx({
      requirements: [
        atomic({ label: "Python", tier: "preferred", category: "technical" }), // lower weight
        atomic({ label: "Python", tier: "must", category: "technical" }), // higher weight
      ],
    });
    const reqs = compileRequirements(context);
    const python = reqs.filter((r) => r.key === "python");
    assert.equal(python.length, 1);
    assert.equal(python[0]!.origin, "required");
  });

  it("drops a requirement classified as eligibility instead of scoring it", () => {
    const context = ctx({
      requirements: [
        atomic({ label: "Work authorization", tier: "must", category: "other", isEligibility: true }),
        atomic({ label: "Python", tier: "must", category: "technical" }),
      ],
    });
    const reqs = compileRequirements(context);
    assert.deepEqual(reqs.map((r) => r.label), ["Python"]);
  });

  it("drops a requirement whose evidence quote fails the hallucination guard", () => {
    const context = ctx({
      requirements: [atomic({ label: "Kubernetes", tier: "must", evidenceQuote: "Kubernetes orchestration" })],
    });
    const reqs = compileRequirements(context, "This job description only mentions Docker.");
    assert.equal(reqs.length, 0);
  });

  it("keeps a requirement whose evidence quote IS supported by the source text", () => {
    const context = ctx({
      requirements: [atomic({ label: "Docker", tier: "must", evidenceQuote: "experience with Docker" })],
    });
    const reqs = compileRequirements(context, "We want experience with Docker in this role.");
    assert.equal(reqs.length, 1);
  });

  it("drops a pure experience-duration label", () => {
    const context = ctx({
      requirements: [atomic({ label: "3+ years", tier: "must", category: "other" })],
    });
    const reqs = compileRequirements(context);
    assert.equal(reqs.length, 0);
  });

  it("flags durationBounded on a label bundling a duration with a real skill", () => {
    const context = ctx({
      requirements: [atomic({ label: "1 year of hands-on Python", tier: "must" })],
    });
    const reqs = compileRequirements(context);
    assert.equal(reqs.length, 1);
    assert.equal(reqs[0]!.durationBounded, true);
  });

  it("preserves an alternativeGroup tag from the atomic requirement", () => {
    const context = ctx({
      requirements: [
        atomic({ label: "React", tier: "must", alternativeGroup: "frontend" }),
        atomic({ label: "Angular", tier: "must", alternativeGroup: "frontend" }),
      ],
    });
    const reqs = compileRequirements(context);
    assert.equal(reqs[0]!.alternativeGroup, "frontend");
    assert.equal(reqs[1]!.alternativeGroup, "frontend");
  });

  it("falls back to the signal lists when there are no atomic requirements", () => {
    const context = ctx({
      requirements: [],
      requiredSkills: [signal({ label: "Python" })],
      preferredSkills: [signal({ label: "Docker", importance: "low" })],
    });
    const reqs = compileRequirements(context);
    const labels = reqs.map((r) => r.label).sort();
    assert.deepEqual(labels, ["Docker", "Python"]);
  });

  it("falls back to the signal lists when EVERY atomic requirement was filtered out", () => {
    const context = ctx({
      requirements: [atomic({ label: "Work authorization", tier: "must", category: "other", isEligibility: true })],
      requiredSkills: [signal({ label: "Python" })],
    });
    const reqs = compileRequirements(context);
    assert.deepEqual(reqs.map((r) => r.label), ["Python"]);
  });

  it("coalesces multiple qualification requirements into the shared degree group", () => {
    const context = ctx({
      requirements: [
        atomic({ label: "Degree in CS", tier: "must", category: "qualification" }),
        atomic({ label: "Degree in SE", tier: "must", category: "qualification" }),
      ],
    });
    const reqs = compileRequirements(context);
    assert.equal(reqs[0]!.alternativeGroup, "degree");
    assert.equal(reqs[1]!.alternativeGroup, "degree");
  });

  it("returns an empty array for a completely empty job context", () => {
    assert.deepEqual(compileRequirements(ctx()), []);
  });
});

describe("extractEligibilityChecks", () => {
  it("extracts an eligibility clause from the atomic requirements", () => {
    const context = ctx({
      requirements: [atomic({ label: "Must be a Singapore Citizen", tier: "must", category: "other" })],
    });
    const checks = extractEligibilityChecks(context);
    assert.equal(checks.length, 1);
    assert.equal(checks[0]!.family, "Citizenship / clearance");
  });

  it("never extracts a scored skill as an eligibility check", () => {
    const context = ctx({
      requirements: [atomic({ label: "Python", tier: "must", category: "technical" })],
    });
    assert.deepEqual(extractEligibilityChecks(context), []);
  });

  it("de-dupes by canonical label", () => {
    const context = ctx({
      requirements: [
        atomic({ label: "Work authorization", tier: "must", category: "other", isEligibility: true }),
        atomic({ label: "work authorization", tier: "must", category: "other", isEligibility: true }),
      ],
    });
    const checks = extractEligibilityChecks(context);
    assert.equal(checks.length, 1);
  });

  it("drops an eligibility clause whose evidence fails the hallucination guard", () => {
    const context = ctx({
      requirements: [
        atomic({
          label: "Must be authorized to work",
          tier: "must",
          category: "other",
          evidenceQuote: "must be legally authorized to work in the US",
        }),
      ],
    });
    const checks = extractEligibilityChecks(context, "This posting says nothing about work authorization.");
    assert.equal(checks.length, 0);
  });

  it("falls back to the signal lists when there are no atomic requirements", () => {
    const context = ctx({
      requirements: [],
      requiredSkills: [signal({ label: "Currently enrolled in a degree program", category: "other" })],
    });
    const checks = extractEligibilityChecks(context);
    assert.equal(checks.length, 1);
    assert.equal(checks[0]!.family, "Enrollment status");
  });

  it("returns an empty array when nothing is eligibility-related", () => {
    const context = ctx({
      requirements: [atomic({ label: "Python", tier: "must", category: "technical" })],
    });
    assert.deepEqual(extractEligibilityChecks(context), []);
  });
});
