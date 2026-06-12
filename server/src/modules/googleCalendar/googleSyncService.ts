import { supabaseAdmin } from "../../lib/supabase.js";
import { getAccessContext } from "./googleConnectionService.js";
import { GoogleTokenError } from "./googleOAuthService.js";
import {
  deleteEvent,
  insertAllDayEvent,
  patchAllDayEvent,
} from "./googleOAuthService.js";

// Reconciles the user's application deadlines with all-day events in their
// InternshipTracker Google calendar. (Phase 2, all-day only for now — timed
// interviews + FreeBusy come later.)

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

export type SyncResult = {
  pushed: number;
  updated: number;
  removed: number;
  skipped: boolean;
  // True when the user is connected but their Google token is dead — the caller
  // should prompt a reconnect rather than treat it as a generic failure.
  expired: boolean;
};

export async function syncDeadlines(userId: string): Promise<SyncResult> {
  // Resolve a live access token. A dead refresh token surfaces here as a
  // GoogleTokenError — report it as `expired` so the UI can prompt a reconnect.
  let ctx: Awaited<ReturnType<typeof getAccessContext>>;
  try {
    ctx = await getAccessContext(userId);
  } catch (err) {
    if (err instanceof GoogleTokenError && err.invalidGrant) {
      return { pushed: 0, updated: 0, removed: 0, skipped: true, expired: true };
    }
    throw err;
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
      "InternshipTracker deadline"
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

  // Update events whose deadline date changed.
  for (const { link, dateStr, summary } of plan.patches) {
    await patchAllDayEvent(accessToken, calendarId, link.google_event_id, summary, dateStr);
    const { error } = await supabaseAdmin
      .from("google_calendar_event_links")
      .update({ synced_deadline: dateStr, updated_at: new Date().toISOString() })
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

  return {
    pushed: plan.inserts.length,
    updated: plan.patches.length,
    removed: plan.deletes.length,
    skipped: false,
    expired: false,
  };
}
