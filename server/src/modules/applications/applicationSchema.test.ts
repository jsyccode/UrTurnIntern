import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createApplicationSchema,
  updateApplicationSchema,
  applicationStatusSchema,
} from "./applicationSchema.js";

// Unit tests for the zod request-body schemas — no DB or network calls.
// Run with the built-in Node test runner: `npm test`.

describe("applicationStatusSchema", () => {
  it("accepts every known status", () => {
    for (const status of [
      "wishlist",
      "applied",
      "oa",
      "interview",
      "offer",
      "rejected",
      "ghosted",
    ]) {
      assert.equal(applicationStatusSchema.parse(status), status);
    }
  });

  it("rejects an unknown status", () => {
    assert.throws(() => applicationStatusSchema.parse("withdrawn"));
  });
});

describe("createApplicationSchema", () => {
  it("accepts a minimal valid body and defaults status to wishlist", () => {
    const result = createApplicationSchema.parse({
      company: "Acme",
      role: "SWE Intern",
    });
    assert.equal(result.status, "wishlist");
    assert.equal(result.company, "Acme");
    assert.equal(result.role, "SWE Intern");
  });

  it("rejects an empty company", () => {
    assert.throws(() =>
      createApplicationSchema.parse({ company: "", role: "SWE Intern" })
    );
  });

  it("rejects an empty role", () => {
    assert.throws(() =>
      createApplicationSchema.parse({ company: "Acme", role: "" })
    );
  });

  it("rejects a company longer than 200 characters", () => {
    assert.throws(() =>
      createApplicationSchema.parse({
        company: "a".repeat(201),
        role: "SWE Intern",
      })
    );
  });

  it("rejects a missing company/role entirely", () => {
    assert.throws(() => createApplicationSchema.parse({}));
  });

  describe("url", () => {
    it("accepts a valid URL", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        url: "https://acme.example/careers",
      });
      assert.equal(result.url, "https://acme.example/careers");
    });

    it("transforms an empty string to null", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        url: "",
      });
      assert.equal(result.url, null);
    });

    it("accepts an explicit null", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        url: null,
      });
      assert.equal(result.url, null);
    });

    it("rejects a malformed URL", () => {
      assert.throws(() =>
        createApplicationSchema.parse({
          company: "Acme",
          role: "SWE Intern",
          url: "not-a-url",
        })
      );
    });
  });

  describe("deadline", () => {
    it("accepts a YYYY-MM-DD date", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        deadline: "2026-08-01",
      });
      assert.equal(result.deadline, "2026-08-01");
    });

    it("accepts a full ISO datetime", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        deadline: "2026-08-01T00:00:00.000Z",
      });
      assert.equal(result.deadline, "2026-08-01T00:00:00.000Z");
    });

    it("transforms an empty string to null", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        deadline: "",
      });
      assert.equal(result.deadline, null);
    });

    it("accepts an explicit null", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        deadline: null,
      });
      assert.equal(result.deadline, null);
    });

    it("rejects a malformed date string", () => {
      assert.throws(() =>
        createApplicationSchema.parse({
          company: "Acme",
          role: "SWE Intern",
          deadline: "08/01/2026",
        })
      );
    });
  });

  it("rejects an invalid status", () => {
    assert.throws(() =>
      createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        status: "not-a-status",
      })
    );
  });

  describe("resumeId", () => {
    it("accepts a valid uuid", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        resumeId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      });
      assert.equal(result.resumeId, "3fa85f64-5717-4562-b3fc-2c963f66afa6");
    });

    it("accepts an explicit null (unlink)", () => {
      const result = createApplicationSchema.parse({
        company: "Acme",
        role: "SWE Intern",
        resumeId: null,
      });
      assert.equal(result.resumeId, null);
    });

    it("is undefined when omitted (leaves any existing link untouched)", () => {
      const result = createApplicationSchema.parse({ company: "Acme", role: "SWE Intern" });
      assert.equal(result.resumeId, undefined);
    });

    it("rejects a non-uuid string", () => {
      assert.throws(() =>
        createApplicationSchema.parse({
          company: "Acme",
          role: "SWE Intern",
          resumeId: "not-a-uuid",
        })
      );
    });
  });
});

describe("updateApplicationSchema", () => {
  it("accepts an empty object (all fields optional)", () => {
    const result = updateApplicationSchema.parse({});
    assert.deepEqual(result, {});
  });

  it("accepts a partial patch with just a status change", () => {
    const result = updateApplicationSchema.parse({ status: "offer" });
    assert.equal(result.status, "offer");
    assert.equal(result.company, undefined);
  });

  it("still validates provided fields against the same rules as create", () => {
    assert.throws(() => updateApplicationSchema.parse({ company: "" }));
    assert.throws(() => updateApplicationSchema.parse({ url: "not-a-url" }));
  });
});
