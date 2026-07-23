import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { documentKindSchema, updateDocumentKindSchema } from "./documentSchema.js";

// Unit tests for the zod document-kind schemas — no DB or network calls.

describe("documentKindSchema", () => {
  it("accepts every known kind", () => {
    for (const kind of ["resume", "cover_letter", "transcript", "other"]) {
      assert.equal(documentKindSchema.parse(kind), kind);
    }
  });

  it("rejects an unknown kind", () => {
    assert.throws(() => documentKindSchema.parse("portfolio"));
  });
});

describe("updateDocumentKindSchema", () => {
  it("accepts a valid body", () => {
    const result = updateDocumentKindSchema.parse({ kind: "resume" });
    assert.equal(result.kind, "resume");
  });

  it("rejects a missing kind", () => {
    assert.throws(() => updateDocumentKindSchema.parse({}));
  });

  it("rejects an invalid kind", () => {
    assert.throws(() => updateDocumentKindSchema.parse({ kind: "essay" }));
  });
});
