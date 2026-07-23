import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { documentRowToDto } from "./documentTypes.js";
import type { DocumentRow } from "./documentTypes.js";

// Unit tests for the row->DTO mapping. No storage/DB calls — the signed URL
// is passed in directly, as it is in documentService (computed separately).

function makeRow(overrides: Partial<DocumentRow> = {}): DocumentRow {
  return {
    id: "doc-1",
    user_id: "user-1",
    application_id: "app-1",
    file_name: "resume.pdf",
    storage_path: "user-1/app-1/uuid-resume.pdf",
    mime_type: "application/pdf",
    size_bytes: 1024,
    kind: "resume",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("documentRowToDto", () => {
  it("maps snake_case row fields to the camelCase DTO", () => {
    const dto = documentRowToDto(makeRow(), "https://signed.example/resume.pdf");
    assert.deepEqual(dto, {
      id: "doc-1",
      applicationId: "app-1",
      fileName: "resume.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024,
      kind: "resume",
      url: "https://signed.example/resume.pdf",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("does not leak user_id or storage_path onto the DTO", () => {
    const dto = documentRowToDto(makeRow(), null) as Record<string, unknown>;
    assert.equal(dto.user_id, undefined);
    assert.equal(dto.storage_path, undefined);
  });

  it("passes through a null url (e.g. when signing failed)", () => {
    const dto = documentRowToDto(makeRow(), null);
    assert.equal(dto.url, null);
  });

  it("passes through null mimeType/sizeBytes", () => {
    const dto = documentRowToDto(makeRow({ mime_type: null, size_bytes: null }), null);
    assert.equal(dto.mimeType, null);
    assert.equal(dto.sizeBytes, null);
  });
});
