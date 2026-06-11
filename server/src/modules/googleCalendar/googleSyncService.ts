import { supabaseAdmin } from "../../lib/supabase.js";
import { getAccessContext } from "./googleConnectionService.js";
import {
  deleteEvent,
  insertAllDayEvent,
  patchAllDayEvent,
} from "./googleOAuthService.js";

// Reconciles the user's application deadlines with all-day events in their
// InternshipTracker Google calendar. (Phase 2, all-day only for now — timed
// interviews + FreeBusy come later.)

type AppRow = {
  id: string;
  company: string;
  role: string;
  deadline: string | null;
};

type LinkRow = {
  id: string;
  application_id: string;
  google_event_id: string;
  synced_deadline: string | null;
};

// Date portion (YYYY-MM-DD) of a deadline timestamp, for an all-day event.
function toDateOnly(deadline: string): string {
  return new Date(deadline).toISOString().slice(0, 10);
}

export type SyncResult = {
  pushed: number;
  updated: number;
  removed: number;
  skipped: boolean;
};

export async function syncDeadlines(userId: string): Promise<SyncResult> {
  // No-op if the user hasn't connected Google.
  const ctx = await getAccessContext(userId);
  if (!ctx) return { pushed: 0, updated: 0, removed: 0, skipped: true };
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

  const linkByApp = new Map(links.map((l) => [l.application_id, l]));
  const appIds = new Set(apps.map((a) => a.id));

  let pushed = 0;
  let updated = 0;
  let removed = 0;

  // Create / update an all-day event for each application deadline.
  for (const app of apps) {
    if (!app.deadline) continue;
    const dateStr = toDateOnly(app.deadline);
    const summary = `${app.company} — ${app.role} (deadline)`;
    const link = linkByApp.get(app.id);

    if (!link) {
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
      pushed++;
    } else if (link.synced_deadline !== dateStr) {
      await patchAllDayEvent(accessToken, calendarId, link.google_event_id, summary, dateStr);
      const { error } = await supabaseAdmin
        .from("google_calendar_event_links")
        .update({ synced_deadline: dateStr, updated_at: new Date().toISOString() })
        .eq("id", link.id);
      if (error) throw new Error(error.message);
      updated++;
    }
  }

  // Delete events whose application/deadline no longer exists.
  for (const link of links) {
    if (!appIds.has(link.application_id)) {
      await deleteEvent(accessToken, calendarId, link.google_event_id).catch(() => undefined);
      const { error } = await supabaseAdmin
        .from("google_calendar_event_links")
        .delete()
        .eq("id", link.id);
      if (error) throw new Error(error.message);
      removed++;
    }
  }

  return { pushed, updated, removed, skipped: false };
}
