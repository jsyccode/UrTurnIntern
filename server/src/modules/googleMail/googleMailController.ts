import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { consumeState, createState } from "../google/oauthState.js";
import {
  buildMailAuthUrl,
  exchangeMailCodeForTokens,
  getGmailProfile,
  isGoogleMailConfigured,
} from "./googleMailOAuthService.js";
import {
  disconnectMailConnection,
  getMailConnection,
  getMailConnectionHealth,
  manualScanCooldownRemainingMs,
} from "./googleMailConnectionService.js";
import {
  establishMailConnection,
  getUnreadEmailNotificationCount,
  listEmailNotifications,
  markAllEmailNotificationsRead,
  markEmailNotificationRead,
  resolveEmailSuggestion,
  scanGoogleMail,
} from "./googleMailNotificationService.js";

const markReadSchema = z.object({
  id: z.string().uuid(),
});

const suggestionParamsSchema = z.object({
  id: z.string().uuid(),
});

const suggestionBodySchema = z.object({
  action: z.enum(["accept", "dismiss"]),
});

export async function connectMailHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!isGoogleMailConfigured()) {
      res.status(503).json({ error: "Google Mail is not configured on the server" });
      return;
    }
    const state = createState(req.user.id);
    // Hint the signed-in user's email so Google's account picker pre-selects
    // it; optional end-to-end (Supabase users can have a null email).
    res.json({ url: buildMailAuthUrl(state, req.user.email ?? undefined) });
  } catch (err) {
    next(err);
  }
}

export async function callbackMailHandler(req: Request, res: Response) {
  const appUrl = env.CLIENT_APP_URL;
  try {
    const code = typeof req.query.code === "string" ? req.query.code : null;
    const state = typeof req.query.state === "string" ? req.query.state : null;
    const oauthError = typeof req.query.error === "string" ? req.query.error : null;

    if (oauthError) {
      res.redirect(`${appUrl}/?gmail=denied`);
      return;
    }
    if (!code || !state) {
      res.redirect(`${appUrl}/?gmail=error`);
      return;
    }

    const userId = consumeState(state);
    if (!userId) {
      res.redirect(`${appUrl}/?gmail=expired`);
      return;
    }

    const tokens = await exchangeMailCodeForTokens(code);
    if (!tokens.refresh_token) {
      res.redirect(`${appUrl}/?gmail=norefresh`);
      return;
    }

    const profile = await getGmailProfile(tokens.access_token);
    await establishMailConnection({
      userId,
      refreshToken: tokens.refresh_token,
      accessToken: tokens.access_token,
      emailAddress: profile.emailAddress,
    });

    res.redirect(`${appUrl}/?gmail=connected`);
  } catch {
    res.redirect(`${appUrl}/?gmail=error`);
  }
}

export async function statusMailHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const health = await getMailConnectionHealth(req.user.id);
    const connection = await getMailConnection(req.user.id);
    res.json({
      configured: isGoogleMailConfigured(),
      connected: health !== "none",
      expired: health === "expired",
      unknown: health === "unknown",
      emailAddress: connection?.email_address ?? null,
    });
  } catch (err) {
    next(err);
  }
}

export async function disconnectMailHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await disconnectMailConnection(req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function scanMailHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const connection = await getMailConnection(req.user.id);
    const cooldownMs = connection
      ? manualScanCooldownRemainingMs(connection.last_scanned_at, Date.now())
      : 0;
    if (cooldownMs > 0) {
      // A scan (manual or scheduled) already started very recently for this
      // user — reject instead of racing it into a duplicate AI classification
      // pass over the same emails. Rounded up so "less than a minute" never
      // reads as "0 minutes".
      const minutes = Math.ceil(cooldownMs / 60000);
      res.status(429).json({
        error: `You just scanned Gmail — try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        code: "scan_cooldown",
      });
      return;
    }

    const result = await scanGoogleMail(req.user.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function listMailNotificationsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    res.json(await listEmailNotifications(req.user.id));
  } catch (err) {
    next(err);
  }
}

export async function markMailNotificationReadHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = markReadSchema.parse(req.params);
    res.json(await markEmailNotificationRead(req.user.id, id));
  } catch (err) {
    next(err);
  }
}

export async function markAllMailNotificationsReadHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await markAllEmailNotificationsRead(req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function getUnreadMailNotificationCountHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    res.json({ count: await getUnreadEmailNotificationCount(req.user.id) });
  } catch (err) {
    next(err);
  }
}

export async function resolveMailSuggestionHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = suggestionParamsSchema.parse(req.params);
    const { action } = suggestionBodySchema.parse(req.body);
    const result = await resolveEmailSuggestion(req.user.id, id, action);

    if (result.status === "not_found") {
      res.status(404).json({ error: "Notification not found" });
      return;
    }
    if (result.status === "conflict") {
      res.status(409).json({ error: result.reason });
      return;
    }
    if (result.status === "application_gone") {
      // The suggested application no longer exists; we already dismissed the
      // suggestion server-side. 410 Gone signals "the thing you wanted acted
      // on is gone" while still returning the updated notification DTO.
      res.status(410).json(result.notification);
      return;
    }
    res.json(result.notification);
  } catch (err) {
    next(err);
  }
}
