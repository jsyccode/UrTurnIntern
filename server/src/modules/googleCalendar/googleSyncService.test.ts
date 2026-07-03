import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  planDeadlineSync,
  planInterviewSync,
  type AppRow,
  type InterviewRow,
  type LinkRow,
} from "./googleSyncService.js";

// Unit tests for the pure reconcile step. These exercise the decision logic
// (what to insert / patch / delete) without any DB or Google network calls.
// Run with the built-in Node test runner: `npm test`.

function app(partial: Partial<AppRow> & { id: string }): AppRow {
  return { company: "Acme", role: "SWE Intern", deadline: null, ...partial };
}

function link(partial: Partial<LinkRow> & { id: string; application_id: string }): LinkRow {
  return {
    google_event_id: `evt-${partial.id}`,
    synced_deadline: null,
    ...partial,
  };
}

describe("planDeadlineSync", () => {
  it("returns an empty plan when there is nothing to do", () => {
    const plan = planDeadlineSync([], []);
    assert.deepEqual(plan, { inserts: [], patches: [], deletes: [] });
  });

  it("inserts an event for an application deadline that has no link yet", () => {
    const apps = [app({ id: "a1", deadline: "2026-07-01T00:00:00Z" })];
    const plan = planDeadlineSync(apps, []);
    assert.equal(plan.inserts.length, 1);
    assert.equal(plan.inserts[0].app.id, "a1");
    assert.equal(plan.inserts[0].dateStr, "2026-07-01");
    assert.ok(plan.inserts[0].summary.includes("(deadline)"));
    assert.equal(plan.patches.length, 0);
    assert.equal(plan.deletes.length, 0);
  });

  it("ignores applications with no deadline", () => {
    const apps = [app({ id: "a1", deadline: null })];
    const plan = planDeadlineSync(apps, []);
    assert.equal(plan.inserts.length, 0);
  });

  it("does nothing when the synced deadline already matches", () => {
    const apps = [app({ id: "a1", deadline: "2026-07-01T00:00:00Z" })];
    const links = [link({ id: "l1", application_id: "a1", synced_deadline: "2026-07-01" })];
    const plan = planDeadlineSync(apps, links);
    assert.equal(plan.inserts.length, 0);
    assert.equal(plan.patches.length, 0);
    assert.equal(plan.deletes.length, 0);
  });

  it("patches an event when the deadline date changed", () => {
    const apps = [app({ id: "a1", deadline: "2026-08-15T00:00:00Z" })];
    const links = [link({ id: "l1", application_id: "a1", synced_deadline: "2026-07-01" })];
    const plan = planDeadlineSync(apps, links);
    assert.equal(plan.patches.length, 1);
    assert.equal(plan.patches[0].link.id, "l1");
    assert.equal(plan.patches[0].dateStr, "2026-08-15");
    assert.equal(plan.inserts.length, 0);
  });

  it("deletes a link whose application no longer exists", () => {
    const links = [link({ id: "l1", application_id: "gone", synced_deadline: "2026-07-01" })];
    const plan = planDeadlineSync([], links);
    assert.equal(plan.deletes.length, 1);
    assert.equal(plan.deletes[0].id, "l1");
  });

  it("handles a mix of insert, patch, and delete in one pass", () => {
    const apps = [
      app({ id: "new", deadline: "2026-09-01T00:00:00Z" }), // -> insert
      app({ id: "changed", deadline: "2026-09-10T00:00:00Z" }), // -> patch
      app({ id: "same", deadline: "2026-09-20T00:00:00Z" }), // -> no-op
    ];
    const links = [
      link({ id: "l-changed", application_id: "changed", synced_deadline: "2026-01-01" }),
      link({ id: "l-same", application_id: "same", synced_deadline: "2026-09-20" }),
      link({ id: "l-orphan", application_id: "deleted-app", synced_deadline: "2026-05-05" }),
    ];
    const plan = planDeadlineSync(apps, links);
    assert.deepEqual(plan.inserts.map((i) => i.app.id), ["new"]);
    assert.deepEqual(plan.patches.map((p) => p.link.id), ["l-changed"]);
    assert.deepEqual(plan.deletes.map((d) => d.id), ["l-orphan"]);
  });
});

function interview(partial: Partial<InterviewRow> & { id: string }): InterviewRow {
  return {
    title: "Interview: Acme — SWE Intern",
    description: null,
    starts_at: "2026-07-01T02:00:00Z",
    ends_at: null,
    status: "confirmed",
    google_event_id: null,
    ...partial,
  };
}

describe("planInterviewSync", () => {
  it("returns an empty plan for no events", () => {
    assert.deepEqual(planInterviewSync([]), { inserts: [], patches: [], deletes: [] });
  });

  it("inserts a confirmed interview that has not been pushed", () => {
    const plan = planInterviewSync([
      interview({ id: "e1", status: "confirmed", google_event_id: null }),
    ]);
    assert.deepEqual(plan.inserts.map((e) => e.id), ["e1"]);
    assert.equal(plan.patches.length, 0);
    assert.equal(plan.deletes.length, 0);
  });

  it("patches a confirmed interview that was already pushed", () => {
    const plan = planInterviewSync([
      interview({ id: "e1", status: "confirmed", google_event_id: "g1" }),
    ]);
    assert.deepEqual(plan.patches.map((e) => e.id), ["e1"]);
    assert.equal(plan.inserts.length, 0);
    assert.equal(plan.deletes.length, 0);
  });

  it("deletes from Google an interview that is no longer confirmed", () => {
    const plan = planInterviewSync([
      interview({ id: "e1", status: "proposed", google_event_id: "g1" }),
    ]);
    assert.deepEqual(plan.deletes.map((e) => e.id), ["e1"]);
    assert.equal(plan.inserts.length, 0);
    assert.equal(plan.patches.length, 0);
  });

  it("ignores a proposed interview that was never pushed", () => {
    const plan = planInterviewSync([
      interview({ id: "e1", status: "proposed", google_event_id: null }),
    ]);
    assert.deepEqual(plan, { inserts: [], patches: [], deletes: [] });
  });
});
