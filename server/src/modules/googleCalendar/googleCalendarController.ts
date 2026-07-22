import type { Request, Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { env } from "../../config/env.js";
import { decryptSecret } from "../../lib/tokenCrypto.js";
import {
  buildAuthUrl,
  createAppCalendar,
  deleteAppCalendar,
  exchangeCodeForTokens,
  isGoogleConfigured,
  refreshAccessToken,
  revokeToken,
} from "./googleOAuthService.js";
import {
  clearInterviewEventIds,
  deleteConnection,
  deleteEventLinks,
  getAccessContext,
  getConnection,
  getConnectionHealth,
  saveConnection,
} from "./googleConnectionService.js";
import { consumeState, createState } from "../google/oauthState.js";
import { syncGoogleCalendar } from "./googleSyncService.js";
import { checkConflicts, reconcileOnConnect } from "./conflictService.js";
import { z } from "zod";

// Body for POST /check-conflicts. Times are full ISO timestamps (what the client
// sends via Date.toISOString()).
const checkConflictsSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }).nullish(),
  excludeEventId: z.string().uuid().nullish(),
});

// POST /api/google-calendar/connect
// Returns the Google consent URL for the authenticated user. The client then
// redirects the browser to it.
export async function connectHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!isGoogleConfigured()) {
      res.status(503).json({ error: "Google Calendar is not configured on the server" });
      return;
    }
    const state = createState(req.user.id);
    // Hint the signed-in user's email so Google's account picker pre-selects
    // it; optional end-to-end (Supabase users can have a null email).
    res.json({ url: buildAuthUrl(state, req.user.email ?? undefined) });
  } catch (err) {
    next(err);
  }
}

// Post-token-exchange setup for a Google Calendar connection: create the
// dedicated calendar, persist the connection, clear any stale event links
// left over from a previous connection, and (best-effort) reconcile existing
// interviews against the user's Google busy blocks. Shared by the OAuth
// callback above AND the combined "Continue with Google" bootstrap endpoint
// (server/src/modules/google/googleBootstrapService.ts), which already has a
// live access token from its own refresh-token exchange — pass it in to skip
// a redundant round trip; otherwise one is minted from `refreshToken`.
export async function establishCalendarConnection(
  userId: string,
  refreshToken: string,
  accessToken?: string
): Promise<void> {
  const token = accessToken ?? (await refreshAccessToken(refreshToken)).access_token;
  const calendarId = await createAppCalendar(token);
  await saveConnection(userId, refreshToken, calendarId);
  // Connecting always creates a fresh calendar, so any links from a previous
  // connection point at events in the old (now orphaned) calendar. Clear them
  // so the next sync re-pushes deadlines and interviews into this new calendar.
  await deleteEventLinks(userId);
  await clearInterviewEventIds(userId);
  // Flag any pre-existing interviews that clash with the user's Google
  // calendar (best-effort — must never block the connect flow).
  try {
    await reconcileOnConnect(userId);
  } catch {
    // ignore — reconciliation is advisory
  }
}

// GET /api/google-calendar/callback
// Google redirects the browser here after consent (NO auth header). We map the
// `state` back to the user, store the refresh token, create the app calendar,
// then bounce the browser back to the client app with a status query param.
export async function callbackHandler(req: Request, res: Response) {
  const appUrl = env.CLIENT_APP_URL;
  try {
    const code = typeof req.query.code === "string" ? req.query.code : null;
    const state = typeof req.query.state === "string" ? req.query.state : null;
    const oauthError = typeof req.query.error === "string" ? req.query.error : null;

    if (oauthError) {
      res.redirect(`${appUrl}/?google=denied`);
      return;
    }
    if (!code || !state) {
      res.redirect(`${appUrl}/?google=error`);
      return;
    }

    const userId = consumeState(state);
    if (!userId) {
      res.redirect(`${appUrl}/?google=expired`);
      return;
    }

    const tokens = await exchangeCodeForTokens(code);
    if (!tokens.refresh_token) {
      // Google only returns a refresh token on first consent. `prompt=consent`
      // should force it; if it's still missing, ask the user to remove access
      // at myaccount.google.com and reconnect.
      res.redirect(`${appUrl}/?google=norefresh`);
      return;
    }

    await establishCalendarConnection(userId, tokens.refresh_token, tokens.access_token);
    res.redirect(`${appUrl}/?google=connected`);
  } catch {
    res.redirect(`${appUrl}/?google=error`);
  }
}

// GET /api/google-calendar/status
export async function statusHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const health = await getConnectionHealth(req.user.id);
    res.json({
      configured: isGoogleConfigured(),
      connected: health !== "none",
      // True when a connection exists but its refresh token is dead — the UI
      // shows a "reconnect" prompt instead of a misleading "connected" status.
      expired: health === "expired",
      // True when the health check failed for a reason other than a confirmed
      // dead grant (network blip, decrypt failure, etc.) — the UI shows a
      // "couldn't verify" hint instead of a false-positive "connected" status.
      unknown: health === "unknown",
    });
  } catch (err) {
    next(err);
  }
}

// Shared by the standalone DELETE /api/google-calendar/connect handler and
// the combined disconnect-both endpoint — revoke at Google (best effort),
// delete the app calendar (best effort), then drop the stored connection and
// sync links either way.
export async function disconnectCalendarConnection(userId: string): Promise<void> {
  const connection = await getConnection(userId);
  if (!connection) return;
  // Best-effort: delete the InternshipTracker calendar (and its events) from
  // the user's account. Needs a live access token, so skip if refresh fails.
  try {
    const ctx = await getAccessContext(userId);
    if (ctx) await deleteAppCalendar(ctx.accessToken, ctx.calendarId);
  } catch {
    // ignore — token may be expired/revoked
  }
  try {
    await revokeToken(decryptSecret(connection.refresh_token_encrypted));
  } catch {
    // Ignore revoke failures — we still drop our copy below.
  }
  await deleteConnection(userId);
  // Clear sync links so a future reconnect re-syncs into the new calendar.
  await deleteEventLinks(userId);
  await clearInterviewEventIds(userId);
}

// DELETE /api/google-calendar/connect
export async function disconnectHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await disconnectCalendarConnection(req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

// POST /api/google-calendar/sync
// Reconcile the user's deadlines + confirmed interviews into their Google calendar.
export async function syncHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await syncGoogleCalendar(req.user.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// POST /api/google-calendar/check-conflicts
// Check a proposed interview time against the user's own timed events and their
// Google calendar's busy blocks. Returns conflicts (warnings) — never blocks.
export async function checkConflictsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { startsAt, endsAt, excludeEventId } = checkConflictsSchema.parse(req.body);
    const result = await checkConflicts(
      req.user.id,
      startsAt,
      endsAt ?? null,
      excludeEventId ?? undefined
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}
