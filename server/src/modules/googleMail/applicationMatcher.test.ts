import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSuggestion,
  kindToSuggestedStatus,
  matchApplication,
  normalizeCompany,
  type MatchableApplication,
} from "./applicationMatcher.js";

// Unit tests for the pure matcher helpers — no DB or AI calls.
// Run with the built-in Node test runner: `npm test`.

function app(partial: Partial<MatchableApplication> & { id: string }): MatchableApplication {
  return { company: "Acme", role: "SWE Intern", status: "applied", ...partial };
}

describe("normalizeCompany", () => {
  it("lowercases, strips punctuation, and collapses whitespace", () => {
    assert.equal(normalizeCompany("  Shopee,  Inc.  "), "shopee");
  });

  it("drops a trailing legal suffix", () => {
    assert.equal(normalizeCompany("Grab Pte Ltd"), "grab");
    assert.equal(normalizeCompany("Acme Corp"), "acme");
    assert.equal(normalizeCompany("Widgets Co"), "widgets");
  });

  it("leaves a bare suffix-only name alone", () => {
    assert.equal(normalizeCompany("Ltd"), "ltd");
  });
});

describe("matchApplication", () => {
  it("matches on normalized company equality", () => {
    const apps = [app({ id: "a1", company: "Shopee Pte Ltd" })];
    const match = matchApplication({ company: "Shopee", role: null }, apps);
    assert.equal(match?.id, "a1");
  });

  it("matches when one side contains the other (both >= 3 chars)", () => {
    const apps = [app({ id: "a1", company: "Grab Holdings" })];
    const match = matchApplication({ company: "Grab", role: null }, apps);
    assert.equal(match?.id, "a1");
  });

  it("returns null when nothing matches", () => {
    const apps = [app({ id: "a1", company: "Grab" })];
    const match = matchApplication({ company: "Shopee", role: null }, apps);
    assert.equal(match, null);
  });

  it("returns null on ambiguous company match with no disambiguating role", () => {
    const apps = [
      app({ id: "a1", company: "Grab", role: "SWE Intern" }),
      app({ id: "a2", company: "Grab", role: "Data Intern" }),
    ];
    const match = matchApplication({ company: "Grab", role: null }, apps);
    assert.equal(match, null);
  });

  it("disambiguates an ambiguous company match using role", () => {
    const apps = [
      app({ id: "a1", company: "Grab", role: "SWE Intern" }),
      app({ id: "a2", company: "Grab", role: "Data Intern" }),
    ];
    const match = matchApplication({ company: "Grab", role: "Data Intern" }, apps);
    assert.equal(match?.id, "a2");
  });

  it("returns null when role still leaves more than one match", () => {
    const apps = [
      app({ id: "a1", company: "Grab", role: "Data Intern" }),
      app({ id: "a2", company: "Grab", role: "Data Intern" }),
    ];
    const match = matchApplication({ company: "Grab", role: "Data Intern" }, apps);
    assert.equal(match, null);
  });

  it("returns null when classification has no company", () => {
    const apps = [app({ id: "a1" })];
    const match = matchApplication({ company: null, role: null }, apps);
    assert.equal(match, null);
  });

  it("accepts a single company match when no role is given to contradict it", () => {
    const apps = [app({ id: "a1", company: "Grab", role: "SWE Intern" })];
    const match = matchApplication({ company: "Grab", role: null }, apps);
    assert.equal(match?.id, "a1");
  });

  it("rejects a single company match when the given role clearly doesn't match it", () => {
    const apps = [app({ id: "a1", company: "Grab", role: "SWE Intern" })];
    const match = matchApplication({ company: "Grab", role: "Data Analyst Intern" }, apps);
    assert.equal(match, null);
  });

  it("still accepts a single company match when the given role loosely matches it", () => {
    const apps = [app({ id: "a1", company: "Grab", role: "Software Engineer Intern" })];
    const match = matchApplication({ company: "Grab", role: "Software Engineer Intern" }, apps);
    assert.equal(match?.id, "a1");
  });
});

describe("kindToSuggestedStatus", () => {
  it("maps outcome kinds to their statuses", () => {
    assert.equal(kindToSuggestedStatus("oa"), "oa");
    assert.equal(kindToSuggestedStatus("interview"), "interview");
    assert.equal(kindToSuggestedStatus("acceptance"), "offer");
    assert.equal(kindToSuggestedStatus("rejection"), "rejected");
  });

  it("returns null for kinds with no status implication", () => {
    assert.equal(kindToSuggestedStatus("recruiter_reply"), null);
    assert.equal(kindToSuggestedStatus("other"), null);
  });
});

describe("buildSuggestion", () => {
  it("suggests a move when matched and the status differs", () => {
    const apps = [app({ id: "a1", company: "Shopee", status: "applied" })];
    const result = buildSuggestion({ company: "Shopee", role: null, kind: "oa" }, apps);
    assert.deepEqual(result, { applicationId: "a1", suggestedStatus: "oa" });
  });

  it("suggests nothing when the application is already at the mapped status", () => {
    const apps = [app({ id: "a1", company: "Shopee", status: "oa" })];
    const result = buildSuggestion({ company: "Shopee", role: null, kind: "oa" }, apps);
    assert.equal(result, null);
  });

  it("suggests nothing when there is no match", () => {
    const apps = [app({ id: "a1", company: "Grab" })];
    const result = buildSuggestion({ company: "Shopee", role: null, kind: "oa" }, apps);
    assert.equal(result, null);
  });

  it("suggests nothing for kinds with no status implication", () => {
    const apps = [app({ id: "a1", company: "Shopee", status: "applied" })];
    const result = buildSuggestion({ company: "Shopee", role: null, kind: "recruiter_reply" }, apps);
    assert.equal(result, null);
  });
});
