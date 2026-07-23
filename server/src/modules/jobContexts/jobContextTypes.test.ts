import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobContextRowToDto } from "./jobContextTypes.js";
import type { JobContext, JobContextRow } from "./jobContextTypes.js";

// Unit tests for the pure row<->DTO mapping. No AI/DB calls.

const emptyJobContext: JobContext = {
  roleSummary: "",
  roleCategory: "unknown",
  seniority: "unknown",
  requiredSkills: [],
  preferredSkills: [],
  technicalKeywords: [],
  analyticsClassification: {
    roleCategory: "Other",
    industry: "Unknown industry",
    confidence: 0,
    reason: "No analytics classification available.",
  },
  confidence: 0,
  warnings: [],
};

describe("jobContextRowToDto", () => {
  it("maps snake_case row fields to the camelCase DTO", () => {
    const row: JobContextRow = {
      id: "jc-1",
      user_id: "user-1",
      application_id: "app-1",
      source_url: "https://boards.example/job/1",
      source_text: "We are hiring...",
      context_json: emptyJobContext,
      status: "ready",
      confidence: 0.8,
      error_message: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    const dto = jobContextRowToDto(row);
    assert.equal(dto.id, "jc-1");
    assert.equal(dto.applicationId, "app-1");
    assert.equal(dto.sourceUrl, "https://boards.example/job/1");
    assert.equal(dto.sourceText, "We are hiring...");
    assert.equal(dto.status, "ready");
    assert.equal(dto.confidence, 0.8);
    assert.equal(dto.errorMessage, null);
    // Not part of DTO
    assert.equal((dto as unknown as Record<string, unknown>).user_id, undefined);
  });
});
