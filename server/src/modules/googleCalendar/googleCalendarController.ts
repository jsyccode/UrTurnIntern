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
import { consumeState, createState } from "./oauthState.js";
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
    res.json({ url: buildAuthUrl(state) });
  } catch (err) {
    next(err);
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

    const calendarId = await createAppCalendar(tokens.access_token);
    await saveConnection(userId, tokens.refresh_token, calendarId);
    // Connecting always creates a fresh calendar, so any links from a previous
    // connection point at events in the old (now orphaned) calendar. Clear them
    // so the next sync re-pushes deadlines and interviews into this new calendar.
    await deleteEventLinks(userId);
    await clearInterviewEventIds(userId);
    // Flag any pre-existing interviews that clash with the user's Google
    // calendar (best-effort — must never block the connect redirect).
    try {
      await reconcileOnConnect(userId);
    } catch {
      // ignore — reconciliation is advisory
    }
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
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/google-calendar/connect
// Revoke the token at Google (best effort) and remove the stored connection.
export async function disconnectHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const connection = await getConnection(req.user.id);
    if (connection) {
      // Best-effort: delete the InternshipTracker calendar (and its events) from
      // the user's account. Needs a live access token, so skip if refresh fails.
      try {
        const ctx = await getAccessContext(req.user.id);
        if (ctx) await deleteAppCalendar(ctx.accessToken, ctx.calendarId);
      } catch {
        // ignore — token may be expired/revoked
      }
      try {
        await revokeToken(decryptSecret(connection.refresh_token_encrypted));
      } catch {
        // Ignore revoke failures — we still drop our copy below.
      }
      await deleteConnection(req.user.id);
      // Clear sync links so a future reconnect re-syncs into the new calendar.
      await deleteEventLinks(req.user.id);
      await clearInterviewEventIds(req.user.id);
    }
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
