import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { toDto } from "./calendarEventService.js";
import type { CalendarEventRow } from "./calendarEventTypes.js";

// Unit tests for the pure row->DTO mapping. No DB calls.

function makeRow(overrides: Partial<CalendarEventRow> = {}): CalendarEventRow {
  return {
    id: "evt-1",
    user_id: "user-1",
    application_id: "app-1",
    title: "On-site interview",
    description: null,
    event_type: "interview",
    starts_at: "2026-08-01T09:00:00.000Z",
    ends_at: "2026-08-01T10:00:00.000Z",
    all_day: false,
    status: "confirmed",
    google_event_id: null,
    needs_review: false,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("toDto", () => {
  it("maps snake_case row fields to the camelCase DTO", () => {
    const dto = toDto(makeRow());
    assert.deepEqual(dto, {
      id: "evt-1",
      applicationId: "app-1",
      title: "On-site interview",
      description: null,
      eventType: "interview",
      startsAt: "2026-08-01T09:00:00.000Z",
      endsAt: "2026-08-01T10:00:00.000Z",
      allDay: false,
      status: "confirmed",
      googleEventId: null,
      needsReview: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("does not leak user_id onto the DTO", () => {
    const dto = toDto(makeRow()) as unknown as Record<string, unknown>;
    assert.equal(dto.user_id, undefined);
  });

  it("passes through a googleEventId and needsReview flag when set", () => {
    const dto = toDto(makeRow({ google_event_id: "gcal-abc", needs_review: true }));
    assert.equal(dto.googleEventId, "gcal-abc");
    assert.equal(dto.needsReview, true);
  });

  it("passes through a null application_id for standalone (non-deadline) events", () => {
    const dto = toDto(makeRow({ application_id: null }));
    assert.equal(dto.applicationId, null);
  });
});
