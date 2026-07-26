import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createCalendarEventSchema,
  updateCalendarEventSchema,
} from "./calendarEventSchema.js";

// Unit tests for the zod request-body schemas. No DB/network calls.

describe("createCalendarEventSchema", () => {
  it("accepts a minimal valid body and applies defaults", () => {
    const result = createCalendarEventSchema.parse({
      title: "Phone screen",
      startsAt: "2026-08-01T09:00:00.000Z",
    });
    assert.equal(result.eventType, "manual");
    assert.equal(result.allDay, false);
    assert.equal(result.status, "confirmed");
  });

  it("rejects an empty title", () => {
    assert.throws(() =>
      createCalendarEventSchema.parse({ title: "", startsAt: "2026-08-01T09:00:00.000Z" })
    );
  });

  it("rejects a title longer than 200 characters", () => {
    assert.throws(() =>
      createCalendarEventSchema.parse({
        title: "a".repeat(201),
        startsAt: "2026-08-01T09:00:00.000Z",
      })
    );
  });

  it("requires startsAt to be present", () => {
    assert.throws(() => createCalendarEventSchema.parse({ title: "Interview" }));
  });

  it("rejects a startsAt that is not a full ISO datetime (e.g. a bare date)", () => {
    assert.throws(() =>
      createCalendarEventSchema.parse({ title: "Interview", startsAt: "2026-08-01" })
    );
  });

  it("accepts an offset-form ISO datetime for startsAt", () => {
    const result = createCalendarEventSchema.parse({
      title: "Interview",
      startsAt: "2026-08-01T09:00:00+08:00",
    });
    assert.equal(result.startsAt, "2026-08-01T09:00:00+08:00");
  });

  it("accepts a null endsAt (nullish)", () => {
    const result = createCalendarEventSchema.parse({
      title: "Interview",
      startsAt: "2026-08-01T09:00:00.000Z",
      endsAt: null,
    });
    assert.equal(result.endsAt, null);
  });

  it("rejects an invalid eventType", () => {
    assert.throws(() =>
      createCalendarEventSchema.parse({
        title: "Interview",
        startsAt: "2026-08-01T09:00:00.000Z",
        eventType: "reminder",
      })
    );
  });

  it("rejects a malformed applicationId (must be a uuid)", () => {
    assert.throws(() =>
      createCalendarEventSchema.parse({
        title: "Interview",
        startsAt: "2026-08-01T09:00:00.000Z",
        applicationId: "not-a-uuid",
      })
    );
  });

  it("accepts a well-formed applicationId uuid", () => {
    const result = createCalendarEventSchema.parse({
      title: "Interview",
      startsAt: "2026-08-01T09:00:00.000Z",
      applicationId: "123e4567-e89b-12d3-a456-426614174000",
    });
    assert.equal(result.applicationId, "123e4567-e89b-12d3-a456-426614174000");
  });
});

describe("updateCalendarEventSchema", () => {
  it("accepts an empty object (all fields optional)", () => {
    const result = updateCalendarEventSchema.parse({});
    assert.deepEqual(result, {});
  });

  it("accepts needsReview even though it's not part of the create schema", () => {
    const result = updateCalendarEventSchema.parse({ needsReview: false });
    assert.equal(result.needsReview, false);
  });

  it("still validates provided fields against the same rules as create", () => {
    assert.throws(() => updateCalendarEventSchema.parse({ title: "" }));
    assert.throws(() => updateCalendarEventSchema.parse({ startsAt: "2026-08-01" }));
  });
});
