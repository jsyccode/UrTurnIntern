import { supabaseAdmin } from "../../lib/supabase.js";
import { getAccessContext } from "./googleConnectionService.js";
import { GoogleTokenError, StaleEventError } from "./googleOAuthService.js";
import {
  deleteEvent,
  insertAllDayEvent,
  insertTimedEvent,
  patchAllDayEvent,
  patchTimedEvent,
} from "./googleOAuthService.js";
import { resolveEnd } from "./conflictUtils.js";

// Reconciles the user's UrTurnIntern events with their dedicated Google
// calendar: application deadlines push as all-day events, and confirmed
// interviews push as timed events. Pure planners (planDeadlineSync /
// planInterviewSync) decide the inserts/patches/deletes; the effectful
// syncGoogleCalendar runs them against Google + the DB.

export type AppRow = {
  id: string;
  company: string;
  role: string;
  deadline: string | null;
};

export type LinkRow = {
  id: string;
  application_id: string;
  google_event_id: string;
  synced_deadline: string | null;
};

// Date portion (YYYY-MM-DD) of a deadline timestamp, for an all-day event.
function toDateOnly(deadline: string): string {
  return new Date(deadline).toISOString().slice(0, 10);
}

function summaryFor(app: AppRow): string {
  return `${app.company} — ${app.role} (deadline)`;
}

// Pure decision step: given the user's applications and the events we've already
// pushed, work out what to insert / patch / delete in Google. No DB or network
// access here, so the reconcile logic can be unit-tested in isolation.
export type SyncPlan = {
  inserts: { app: AppRow; dateStr: string; summary: string }[];
  patches: { link: LinkRow; dateStr: string; summary: string }[];
  deletes: LinkRow[];
};

export function planDeadlineSync(apps: AppRow[], links: LinkRow[]): SyncPlan {
  const linkByApp = new Map(links.map((l) => [l.application_id, l]));
  const appIds = new Set(apps.map((a) => a.id));

  const inserts: SyncPlan["inserts"] = [];
  const patches: SyncPlan["patches"] = [];

  for (const app of apps) {
    if (!app.deadline) continue;
    const dateStr = toDateOnly(app.deadline);
    const summary = summaryFor(app);
    const link = linkByApp.get(app.id);

    if (!link) {
      inserts.push({ app, dateStr, summary });
    } else if (link.synced_deadline !== dateStr) {
      patches.push({ link, dateStr, summary });
    }
  }

  // Events whose application (or its deadline) no longer exists.
  const deletes = links.filter((l) => !appIds.has(l.application_id));

  return { inserts, patches, deletes };
}

// A timed interview event from `calendar_events`. Unlike deadlines (which use
// the links table), interviews store their Google id on the row itself.
export type InterviewRow = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  status: "proposed" | "confirmed";
  google_event_id: string | null;
};

export type InterviewSyncPlan = {
  inserts: InterviewRow[]; // confirmed, not yet pushed
  patches: InterviewRow[]; // confirmed and pushed -> keep Google in step
  deletes: InterviewRow[]; // pushed but no longer confirmed -> remove from Google
};

// Pure decision step for interviews. Only CONFIRMED interviews belong in Google;
// a "proposed" interview (the user chose "keep in app only" on a conflict) is
// removed from Google if it was previously pushed. Patches are unconditional for
// confirmed+pushed rows — interviews are few, so re-patching is cheaper than
// tracking a separate "last synced" marker.
export function planInterviewSync(events: InterviewRow[]): InterviewSyncPlan {
  const inserts: InterviewRow[] = [];
  const patches: InterviewRow[] = [];
  const deletes: InterviewRow[] = [];
  for (const ev of events) {
    const confirmed = ev.status === "confirmed";
    if (confirmed && !ev.google_event_id) inserts.push(ev);
    else if (confirmed && ev.google_event_id) patches.push(ev);
    else if (!confirmed && ev.google_event_id) deletes.push(ev);
  }
  return { inserts, patches, deletes };
}

export type SyncResult = {
  pushed: number;
  updated: number;
  removed: number;
  skipped: boolean;
  // True when the user is connected but their Google token is dead — the caller
  // should prompt a reconnect rather than treat it as a generic failure.
  expired: boolean;
};

export async function syncGoogleCalendar(userId: string): Promise<SyncResult> {
  // Resolve a live access token. A dead refresh token surfaces here as a
  // GoogleTokenError — report it as `expired` so the UI can prompt a reconnect.
  // Any OTHER failure (a decrypt error on the stored token, a network blip, Google
  // briefly 5xx-ing) is the same "can't confirm right now" situation `/status`
  // already treats as `unknown` — skip quietly rather than surface a raw 500 for
  // what's likely a transient hiccup, not something the user can act on.
  let ctx: Awaited<ReturnType<typeof getAccessContext>>;
  try {
    ctx = await getAccessContext(userId);
  } catch (err) {
    const expired = err instanceof GoogleTokenError && err.invalidGrant;
    return { pushed: 0, updated: 0, removed: 0, skipped: true, expired };
  }
  // No-op if the user hasn't connected Google.
  if (!ctx) return { pushed: 0, updated: 0, removed: 0, skipped: true, expired: false };
  const { accessToken, calendarId } = ctx;

  const { data: appsData, error: appsErr } = await supabaseAdmin
    .from("applications")
    .select("id, company, role, deadline")
    .eq("user_id", userId)
    .not("deadline", "is", null);
  if (appsErr) throw new Error(appsErr.message);
  const apps = (appsData ?? []) as AppRow[];

  const { data: linksData, error: linksErr } = await supabaseAdmin
    .from("google_calendar_event_links")
    .select("id, application_id, google_event_id, synced_deadline")
    .eq("user_id", userId);
  if (linksErr) throw new Error(linksErr.message);
  const links = (linksData ?? []) as LinkRow[];

  const plan = planDeadlineSync(apps, links);

  // Create a new all-day event for each unsynced deadline.
  for (const { app, dateStr, summary } of plan.inserts) {
    const eventId = await insertAllDayEvent(
      accessToken,
      calendarId,
      summary,
      dateStr,
      "UrTurnIntern deadline"
    );
    const { error } = await supabaseAdmin
      .from("google_calendar_event_links")
      .insert({
        user_id: userId,
        application_id: app.id,
        google_event_id: eventId,
        synced_deadline: dateStr,
      });
    if (error) throw new Error(error.message);
  }

  // Update events whose deadline date changed. If Google no longer knows the
  // stored event id (deleted by hand, or left behind in a previous connection's
  // calendar), re-create the event instead of failing the sync.
  for (const { link, dateStr, summary } of plan.patches) {
    let eventId = link.google_event_id;
    try {
      await patchAllDayEvent(accessToken, calendarId, eventId, summary, dateStr);
    } catch (err) {
      if (!(err instanceof StaleEventError)) throw err;
      eventId = await insertAllDayEvent(
        accessToken,
        calendarId,
        summary,
        dateStr,
        "UrTurnIntern deadline"
      );
    }
    const { error } = await supabaseAdmin
      .from("google_calendar_event_links")
      .update({
        google_event_id: eventId,
        synced_deadline: dateStr,
        updated_at: new Date().toISOString(),
      })
      .eq("id", link.id);
    if (error) throw new Error(error.message);
  }

  // Remove events whose application/deadline is gone.
  for (const link of plan.deletes) {
    await deleteEvent(accessToken, calendarId, link.google_event_id).catch(() => undefined);
    const { error } = await supabaseAdmin
      .from("google_calendar_event_links")
      .delete()
      .eq("id", link.id);
    if (error) throw new Error(error.message);
  }

  // --- Interviews (confirmed timed events from calendar_events) ---
  const { data: evData, error: evErr } = await supabaseAdmin
    .from("calendar_events")
    .select("id, title, description, starts_at, ends_at, status, google_event_id")
    .eq("user_id", userId)
    .eq("event_type", "interview");
  if (evErr) throw new Error(evErr.message);
  const interviews = (evData ?? []) as InterviewRow[];

  const iPlan = planInterviewSync(interviews);

  // Push newly-confirmed interviews and record their Google id on the row.
  for (const ev of iPlan.inserts) {
    const eventId = await insertTimedEvent(
      accessToken,
      calendarId,
      ev.title,
      ev.starts_at,
      resolveEnd(ev.starts_at, ev.ends_at),
      ev.description ?? undefined
    );
    const { error } = await supabaseAdmin
      .from("calendar_events")
      .update({ google_event_id: eventId })
      .eq("id", ev.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
  }

  // Keep already-pushed interviews in step (time/title may have changed). A
  // stale event id (event deleted in Google, or pointing into an old calendar
  // from a previous connection) means re-create rather than fail.
  for (const ev of iPlan.patches) {
    try {
      await patchTimedEvent(
        accessToken,
        calendarId,
        ev.google_event_id as string,
        ev.title,
        ev.starts_at,
        resolveEnd(ev.starts_at, ev.ends_at)
      );
    } catch (err) {
      if (!(err instanceof StaleEventError)) throw err;
      const eventId = await insertTimedEvent(
        accessToken,
        calendarId,
        ev.title,
        ev.starts_at,
        resolveEnd(ev.starts_at, ev.ends_at),
        ev.description ?? undefined
      );
      const { error } = await supabaseAdmin
        .from("calendar_events")
        .update({ google_event_id: eventId })
        .eq("id", ev.id)
        .eq("user_id", userId);
      if (error) throw new Error(error.message);
    }
  }

  // Remove from Google interviews that are no longer confirmed; clear the id so
  // a later re-confirm re-pushes cleanly.
  for (const ev of iPlan.deletes) {
    await deleteEvent(accessToken, calendarId, ev.google_event_id as string).catch(
      () => undefined
    );
    const { error } = await supabaseAdmin
      .from("calendar_events")
      .update({ google_event_id: null })
      .eq("id", ev.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
  }

  return {
    pushed: plan.inserts.length + iPlan.inserts.length,
    updated: plan.patches.length + iPlan.patches.length,
    removed: plan.deletes.length + iPlan.deletes.length,
    skipped: false,
    expired: false,
  };
}

// Best-effort removal of a single pushed event from the user's Google calendar.
// Used when a calendar_events row is deleted directly (e.g. moving a card out of
// Interview), since the row — and its google_event_id — vanish with it, so the
// reconcile sweep can never see it. Failures are swallowed: a leftover Google
// event must not block the in-app delete.
export async function deleteGoogleEvent(
  userId: string,
  googleEventId: string
): Promise<void> {
  try {
    const ctx = await getAccessContext(userId);
    if (!ctx) return;
    await deleteEvent(ctx.accessToken, ctx.calendarId, googleEventId);
  } catch {
    // ignore — token expired/revoked, or the event is already gone
  }
}
