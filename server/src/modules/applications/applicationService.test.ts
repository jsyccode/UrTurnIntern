import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isApplicationStatus,
  getStatusPayload,
  getAnalyticsClassification,
  deriveResumeSummary,
  toDto,
  buildStatusHistory,
} from "./applicationService.js";
import type { ApplicationRow, ActivityEventRow } from "./applicationTypes.js";

// Unit tests for the pure row<->DTO mapping and status-history assembly logic
// in the applications service. No Supabase/network calls — these functions
// take plain data in and return plain data out.

function makeRow(overrides: Partial<ApplicationRow> = {}): ApplicationRow {
  return {
    id: "app-1",
    user_id: "user-1",
    company: "Acme",
    role: "SWE Intern",
    platform: null,
    url: null,
    status: "applied",
    job_description: null,
    deadline: null,
    resume_id: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("isApplicationStatus", () => {
  it("accepts every known status string", () => {
    for (const s of ["wishlist", "applied", "oa", "interview", "offer", "rejected", "ghosted"]) {
      assert.equal(isApplicationStatus(s), true);
    }
  });

  it("rejects unknown strings and non-strings", () => {
    assert.equal(isApplicationStatus("withdrawn"), false);
    assert.equal(isApplicationStatus(null), false);
    assert.equal(isApplicationStatus(undefined), false);
    assert.equal(isApplicationStatus(42), false);
  });
});

describe("getStatusPayload", () => {
  it("extracts old and new status from a well-formed payload", () => {
    const result = getStatusPayload({ old_status: "applied", new_status: "interview" });
    assert.deepEqual(result, { oldStatus: "applied", newStatus: "interview" });
  });

  it("returns nulls when payload is not an object", () => {
    assert.deepEqual(getStatusPayload(null), { oldStatus: null, newStatus: null });
    assert.deepEqual(getStatusPayload("string"), { oldStatus: null, newStatus: null });
    assert.deepEqual(getStatusPayload(undefined), { oldStatus: null, newStatus: null });
  });

  it("returns null for fields with invalid status values", () => {
    const result = getStatusPayload({ old_status: "bogus", new_status: 123 });
    assert.deepEqual(result, { oldStatus: null, newStatus: null });
  });

  it("handles a payload missing one of the two fields", () => {
    const result = getStatusPayload({ new_status: "offer" });
    assert.deepEqual(result, { oldStatus: null, newStatus: "offer" });
  });
});

describe("getAnalyticsClassification", () => {
  it("returns null when there are no job contexts", () => {
    assert.equal(getAnalyticsClassification(makeRow()), null);
  });

  it("returns null when the only job context is not ready", () => {
    const row = { ...makeRow(), job_contexts: { status: "pending", context_json: null, source_text: null } };
    assert.equal(getAnalyticsClassification(row), null);
  });

  it("extracts classification from a ready single job_contexts object", () => {
    const row = {
      ...makeRow(),
      job_contexts: {
        status: "ready",
        source_text: "some JD",
        context_json: {
          analyticsClassification: {
            roleCategory: "Software Engineering",
            industry: "Fintech",
            confidence: 0.8,
            reason: "matches SWE keywords",
          },
        },
      },
    };
    assert.deepEqual(getAnalyticsClassification(row), {
      roleCategory: "Software Engineering",
      industry: "Fintech",
      confidence: 0.8,
      reason: "matches SWE keywords",
    });
  });

  it("finds the ready context inside an array of job_contexts", () => {
    const row = {
      ...makeRow(),
      job_contexts: [
        { status: "pending", context_json: null, source_text: null },
        {
          status: "ready",
          source_text: "jd",
          context_json: {
            analyticsClassification: {
              roleCategory: "Data",
              industry: "Health",
              confidence: 0.5,
              reason: "ok",
            },
          },
        },
      ],
    };
    assert.deepEqual(getAnalyticsClassification(row), {
      roleCategory: "Data",
      industry: "Health",
      confidence: 0.5,
      reason: "ok",
    });
  });

  it("falls back to defaults for malformed classification fields", () => {
    const row = {
      ...makeRow(),
      job_contexts: {
        status: "ready",
        source_text: "jd",
        context_json: { analyticsClassification: { roleCategory: 42 } },
      },
    };
    assert.deepEqual(getAnalyticsClassification(row), {
      roleCategory: "Other",
      industry: "Unknown industry",
      confidence: 0,
      reason: "",
    });
  });

  it("returns null when context_json has no analyticsClassification", () => {
    const row = {
      ...makeRow(),
      job_contexts: { status: "ready", source_text: "jd", context_json: {} },
    };
    assert.equal(getAnalyticsClassification(row), null);
  });
});

describe("toDto", () => {
  it("maps a bare row (no job contexts/documents) to its DTO shape", () => {
    const row = makeRow({ job_description: "some notes" });
    const dto = toDto(row);
    assert.equal(dto.id, "app-1");
    assert.equal(dto.notes, "some notes");
    assert.equal(dto.jobDescription, null);
    assert.equal(dto.roleCategory, null);
    assert.equal(dto.industry, null);
    assert.equal(dto.analyticsConfidence, null);
    assert.equal(dto.analyticsReason, null);
    assert.equal(dto.documentCount, 0);
    assert.equal(dto.resume, null);
    assert.deepEqual(dto.otherDocuments, []);
  });

  it("pulls jobDescription from the ready job_contexts source_text (distinct from notes)", () => {
    const row = {
      ...makeRow({ job_description: "user notes" }),
      job_contexts: { status: "ready", source_text: "scraped JD text", context_json: {} },
    };
    const dto = toDto(row);
    assert.equal(dto.notes, "user notes");
    assert.equal(dto.jobDescription, "scraped JD text");
  });

  it("counts attached documents, including one tagged as the resume", () => {
    const row = {
      ...makeRow(),
      documents: [
        { id: "d1", file_name: "resume.pdf", kind: "resume" as const },
        { id: "d2", file_name: "transcript.pdf", kind: "transcript" as const },
      ],
    };
    assert.equal(toDto(row).documentCount, 2);
  });

  it("surfaces an uploaded resume document and excludes it from otherDocuments", () => {
    const row = {
      ...makeRow(),
      documents: [
        { id: "d1", file_name: "resume.pdf", kind: "resume" as const },
        { id: "d2", file_name: "cover-letter.pdf", kind: "cover_letter" as const },
      ],
    };
    const dto = toDto(row);
    assert.deepEqual(dto.resume, { source: "upload", id: "d1", fileName: "resume.pdf" });
    assert.deepEqual(dto.otherDocuments, [
      { id: "d2", fileName: "cover-letter.pdf", kind: "cover_letter" },
    ]);
  });

  it("prefers a library resume over an uploaded resume document", () => {
    const row = {
      ...makeRow(),
      resumes: { id: "r1", title: "Master Resume" },
      documents: [{ id: "d1", file_name: "resume.pdf", kind: "resume" as const }],
    };
    const dto = toDto(row);
    assert.deepEqual(dto.resume, { source: "library", id: "r1", title: "Master Resume" });
  });
});

describe("deriveResumeSummary", () => {
  it("returns null when there is no library resume or uploaded resume document", () => {
    assert.equal(deriveResumeSummary(null, []), null);
    assert.equal(
      deriveResumeSummary(null, [{ id: "d1", file_name: "cv.pdf", kind: "other" }]),
      null
    );
  });

  it("returns the library resume when set", () => {
    assert.deepEqual(deriveResumeSummary({ id: "r1", title: "Master Resume" }, []), {
      source: "library",
      id: "r1",
      title: "Master Resume",
    });
  });

  it("falls back to a document tagged kind=resume", () => {
    const documents = [
      { id: "d1", file_name: "cover.pdf", kind: "cover_letter" as const },
      { id: "d2", file_name: "resume.pdf", kind: "resume" as const },
    ];
    assert.deepEqual(deriveResumeSummary(null, documents), {
      source: "upload",
      id: "d2",
      fileName: "resume.pdf",
    });
  });

  it("prefers the library resume even when a resume-tagged document also exists", () => {
    const documents = [{ id: "d1", file_name: "resume.pdf", kind: "resume" as const }];
    assert.deepEqual(deriveResumeSummary({ id: "r1", title: "Master Resume" }, documents), {
      source: "library",
      id: "r1",
      title: "Master Resume",
    });
  });
});

describe("buildStatusHistory", () => {
  const application = { id: "app-1", status: "offer" as const, created_at: "2026-01-01T00:00:00.000Z" };

  it("returns just the creation entry when there are no status_changed events", () => {
    const history = buildStatusHistory(application, []);
    assert.deepEqual(history, [
      { id: "app-1-created", status: "offer", movedAt: "2026-01-01T00:00:00.000Z", fromStatus: null },
    ]);
  });

  it("uses the first event's fromStatus as the creation entry's status", () => {
    const events: ActivityEventRow[] = [
      {
        id: "e1",
        user_id: "user-1",
        application_id: "app-1",
        kind: "status_changed",
        payload: { old_status: "wishlist", new_status: "applied" },
        created_at: "2026-01-02T00:00:00.000Z",
      },
    ];
    const history = buildStatusHistory(application, events);
    assert.equal(history[0].status, "wishlist");
    assert.equal(history[0].fromStatus, null);
    assert.deepEqual(history[1], {
      id: "e1",
      status: "applied",
      movedAt: "2026-01-02T00:00:00.000Z",
      fromStatus: "wishlist",
    });
  });

  it("preserves event order and skips events with no resolvable new_status", () => {
    const events: ActivityEventRow[] = [
      {
        id: "e1",
        user_id: "user-1",
        application_id: "app-1",
        kind: "status_changed",
        payload: { old_status: "wishlist", new_status: "applied" },
        created_at: "2026-01-02T00:00:00.000Z",
      },
      {
        id: "e2",
        user_id: "user-1",
        application_id: "app-1",
        kind: "status_changed",
        payload: { garbage: true },
        created_at: "2026-01-03T00:00:00.000Z",
      },
      {
        id: "e3",
        user_id: "user-1",
        application_id: "app-1",
        kind: "status_changed",
        payload: { old_status: "applied", new_status: "interview" },
        created_at: "2026-01-04T00:00:00.000Z",
      },
    ];
    const history = buildStatusHistory(application, events);
    assert.deepEqual(
      history.map((h) => h.id),
      ["app-1-created", "e1", "e3"]
    );
  });

  it("falls back to the application's current status when there are no events", () => {
    const history = buildStatusHistory({ ...application, status: "ghosted" }, []);
    assert.equal(history[0].status, "ghosted");
  });
});
