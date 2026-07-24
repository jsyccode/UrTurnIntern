import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeJobSchema,
  atomicRequirementSchema,
  jobContextSchema,
} from "./jobContextSchema.js";

// Unit tests for the zod schemas guarding AI-extracted job context data and
// the analyze-job request body. No AI/DB calls.

describe("analyzeJobSchema", () => {
  it("accepts a pasted job description of sufficient length with no url", () => {
    const result = analyzeJobSchema.parse({
      pastedJobDescription: "x".repeat(50),
    });
    assert.equal(result.sourceUrl, undefined);
  });

  it("rejects a job description shorter than 50 characters", () => {
    assert.throws(() =>
      analyzeJobSchema.parse({ pastedJobDescription: "too short" })
    );
  });

  it("accepts a valid sourceUrl", () => {
    const result = analyzeJobSchema.parse({
      sourceUrl: "https://boards.example/job/123",
      pastedJobDescription: "x".repeat(50),
    });
    assert.equal(result.sourceUrl, "https://boards.example/job/123");
  });

  it("accepts a null sourceUrl (nullish)", () => {
    const result = analyzeJobSchema.parse({
      sourceUrl: null,
      pastedJobDescription: "x".repeat(50),
    });
    assert.equal(result.sourceUrl, null);
  });

  it("rejects a malformed sourceUrl", () => {
    assert.throws(() =>
      analyzeJobSchema.parse({
        sourceUrl: "not-a-url",
        pastedJobDescription: "x".repeat(50),
      })
    );
  });
});

describe("atomicRequirementSchema — null-to-undefined coercion for optional fields", () => {
  const base = {
    label: "React",
    tier: "must" as const,
    importance: "high" as const,
    category: "technical" as const,
    evidenceQuote: "must know React",
    confidence: 0.9,
  };

  it("accepts fieldOfStudy/alternativeGroup/isEligibility as null (LLM often emits null, not undefined)", () => {
    const result = atomicRequirementSchema.parse({
      ...base,
      fieldOfStudy: null,
      alternativeGroup: null,
      isEligibility: null,
    });
    assert.equal(result.fieldOfStudy, undefined);
    assert.equal(result.alternativeGroup, undefined);
    assert.equal(result.isEligibility, undefined);
  });

  it("accepts the fields when actually present", () => {
    const result = atomicRequirementSchema.parse({
      ...base,
      fieldOfStudy: "Computer Science",
      isEligibility: true,
    });
    assert.equal(result.fieldOfStudy, "Computer Science");
    assert.equal(result.isEligibility, true);
  });

  it("accepts the fields when omitted entirely", () => {
    const result = atomicRequirementSchema.parse(base);
    assert.equal(result.fieldOfStudy, undefined);
  });

  it("rejects an invalid tier/category/importance enum value", () => {
    assert.throws(() => atomicRequirementSchema.parse({ ...base, tier: "nice_to_have" }));
    assert.throws(() => atomicRequirementSchema.parse({ ...base, category: "vibes" }));
    assert.throws(() => atomicRequirementSchema.parse({ ...base, importance: "urgent" }));
  });

  it("rejects confidence outside [0,1]", () => {
    assert.throws(() => atomicRequirementSchema.parse({ ...base, confidence: 1.5 }));
    assert.throws(() => atomicRequirementSchema.parse({ ...base, confidence: -0.1 }));
  });
});

describe("jobContextSchema", () => {
  const validBase = {
    roleSummary: "Backend internship",
    roleCategory: "backend" as const,
    seniority: "internship" as const,
    requiredSkills: [],
    preferredSkills: [],
    technicalKeywords: [],
    confidence: 0.7,
    warnings: [],
  };

  it("accepts a minimal valid job context and defaults analyticsClassification", () => {
    const result = jobContextSchema.parse(validBase);
    assert.deepEqual(result.analyticsClassification, {
      roleCategory: "Other",
      industry: "Unknown industry",
      confidence: 0,
      reason: "No analytics classification available.",
    });
  });

  it("accepts an explicit analyticsClassification", () => {
    const result = jobContextSchema.parse({
      ...validBase,
      analyticsClassification: {
        roleCategory: "Software Engineering",
        industry: "Fintech",
        confidence: 0.9,
        reason: "matches",
      },
    });
    assert.equal(result.analyticsClassification.roleCategory, "Software Engineering");
  });

  it("allows requirements to be entirely absent (older cached records)", () => {
    const result = jobContextSchema.parse(validBase);
    assert.equal(result.requirements, undefined);
  });

  it("rejects an invalid roleCategory", () => {
    assert.throws(() => jobContextSchema.parse({ ...validBase, roleCategory: "marketing" }));
  });

  it("rejects an invalid seniority", () => {
    assert.throws(() => jobContextSchema.parse({ ...validBase, seniority: "senior" }));
  });
});
