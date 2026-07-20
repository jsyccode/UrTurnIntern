import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { deriveSignalListsFromRequirements } from "./jobContextAiService.js";
import type { AtomicRequirement } from "../jobContexts/jobContextTypes.js";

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
