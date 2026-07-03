import { supabaseAdmin } from "../../lib/supabase.js";
import { getAccessContext } from "./googleConnectionService.js";
import { queryFreeBusy } from "./googleOAuthService.js";
import { findOverlaps, resolveEnd } from "./conflictUtils.js";

// Conflict detection for interviews. A proposed time is checked against:
//   1. the user's own timed calendar events  (internship-vs-internship)
//   2. their personal Google calendar's busy blocks via FreeBusy on `primary`
//      (internship-vs-personal — busy/free only, never event details)
// We query FreeBusy on `primary` only: our own events already live in
// calendar_events, and the dedicated InternshipTracker calendar merely mirrors
// them, so including it would double-count and clash with the event itself.

export type Conflict = {
  source: "app" | "google";
  title: string;
  start: string;
  end: string;
};

export type ConflictCheck = {
  conflicts: Conflict[];
  // Whether we actually reached Google. False when the user isn't connected or
  // their token is dead, so the UI can say "checked your app events only".
  googleChecked: boolean;
};

type TimedEventRow = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
};

// The user's timed (non-all-day) events as intervals, optionally excluding one
// (the interview being rescheduled, so it doesn't clash with itself).
async function loadTimedEvents(
  userId: string,
  excludeEventId?: string
): Promise<TimedEventRow[]> {
  let query = supabaseAdmin
    .from("calendar_events")
    .select("id, title, starts_at, ends_at")
    .eq("user_id", userId)
    .eq("all_day", false);
  if (excludeEventId) query = query.neq("id", excludeEventId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as TimedEventRow[];
}

export async function checkConflicts(
  userId: string,
  startsAt: string,
  endsAt: string | null,
  excludeEventId?: string
): Promise<ConflictCheck> {
  const proposedEnd = resolveEnd(startsAt, endsAt);

  // 1) Internal: the user's other timed events.
  const events = await loadTimedEvents(userId, excludeEventId);
  const appIntervals = events.map((e) => ({
    title: e.title,
    start: e.starts_at,
    end: resolveEnd(e.starts_at, e.ends_at),
  }));
  const appConflicts: Conflict[] = findOverlaps(startsAt, proposedEnd, appIntervals).map(
    (e) => ({ source: "app", title: e.title, start: e.start, end: e.end })
  );

  // 2) Personal: Google FreeBusy on the primary calendar (busy blocks only).
  let googleChecked = false;
  let googleConflicts: Conflict[] = [];
  try {
    const ctx = await getAccessContext(userId);
    if (ctx) {
      const busy = await queryFreeBusy(ctx.accessToken, ["primary"], startsAt, proposedEnd);
      googleChecked = true;
      googleConflicts = findOverlaps(startsAt, proposedEnd, busy).map((b) => ({
        source: "google",
        title: "Busy (Google Calendar)",
        start: b.start,
        end: b.end,
      }));
    }
  } catch {
    // Not connected, dead token, or a transient Google error: fall back to
    // app-only checking. Conflict detection is best-effort advice, never a hard
    // gate, so this isn't surfaced as an error.
    googleChecked = false;
  }

  return { conflicts: [...appConflicts, ...googleConflicts], googleChecked };
}

// Connect-time reconciliation (#3): flag existing confirmed interviews that
// clash with the user's personal Google calendar, so the UI can show a "needs
// review" list. Resets flags first so reconnecting recomputes cleanly.
// Best-effort: a Google failure leaves flags untouched rather than blocking the
// connect flow.
export async function reconcileOnConnect(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from("calendar_events")
    .select("id, starts_at, ends_at")
    .eq("user_id", userId)
    .eq("event_type", "interview")
    .eq("status", "confirmed")
    .eq("all_day", false);
  if (error) throw new Error(error.message);
  const events = (data ?? []) as { id: string; starts_at: string; ends_at: string | null }[];
  if (events.length === 0) return;

  // Clear prior flags so this sweep is the single source of truth.
  await supabaseAdmin
    .from("calendar_events")
    .update({ needs_review: false })
    .eq("user_id", userId)
    .eq("event_type", "interview");

  let ctx: Awaited<ReturnType<typeof getAccessContext>>;
  try {
    ctx = await getAccessContext(userId);
  } catch {
    return; // token problem — skip the sweep
  }
  if (!ctx) return;

  // One FreeBusy call spanning all the interviews, then test each locally.
  const ends = events.map((e) => resolveEnd(e.starts_at, e.ends_at));
  const timeMin = new Date(
    Math.min(...events.map((e) => new Date(e.starts_at).getTime()))
  ).toISOString();
  const timeMax = new Date(
    Math.max(...ends.map((e) => new Date(e).getTime()))
  ).toISOString();

  let busy;
  try {
    busy = await queryFreeBusy(ctx.accessToken, ["primary"], timeMin, timeMax);
  } catch {
    return; // best-effort
  }

  const clashIds = events
    .filter(
      (e) =>
        findOverlaps(e.starts_at, resolveEnd(e.starts_at, e.ends_at), busy).length > 0
    )
    .map((e) => e.id);

  if (clashIds.length > 0) {
    const { error: upErr } = await supabaseAdmin
      .from("calendar_events")
      .update({ needs_review: true })
      .in("id", clashIds)
      .eq("user_id", userId);
    if (upErr) throw new Error(upErr.message);
  }
}
