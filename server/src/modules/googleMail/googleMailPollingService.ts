import { listConnectedMailUserIds } from "./googleMailConnectionService.js";
import { scanGoogleMail } from "./googleMailNotificationService.js";
import { GoogleMailTokenError } from "./googleMailOAuthService.js";

export type MailPollUserResult =
  | { userId: string; status: "ok"; scanned: number; created: number; skipped: number; errored: number }
  | { userId: string; status: "error"; message: string }
  | { userId: string; status: "skipped_expired" };

export type MailPollSummary = {
  usersProcessed: number;
  usersFailed: number;
  // Connections with a confirmed-dead refresh token (Google rejected it with
  // invalid_grant) — expected once a user revokes access or their token
  // expires, not a real failure, and already surfaced to the user as a
  // "reconnect" prompt (see getMailConnectionHealth). Counted separately so
  // it doesn't read as an alarming error on every single hourly run until
  // the user reconnects.
  usersSkippedExpired: number;
  results: MailPollUserResult[];
};

// The scheduled entry point: scans every connected user in turn. One user's
// failure (dead connection, transient Gmail/AI error, anything) must never
// stop the rest of the batch — each user is isolated in its own try/catch.
//
// Deliberately sequential, not parallel: post-seeding (see
// establishMailConnection) each user's scan is normally trivial — a handful
// of emails at most — so a simple loop is fast enough at the scale this app
// runs at (a manually-whitelisted, unverified-app user cap). Revisit only if
// batch runtime actually becomes a problem.
export async function scanAllConnectedMailUsers(): Promise<MailPollSummary> {
  const userIds = await listConnectedMailUserIds();
  const results: MailPollUserResult[] = [];
  let usersFailed = 0;
  let usersSkippedExpired = 0;

  for (const userId of userIds) {
    try {
      const result = await scanGoogleMail(userId);
      results.push({ userId, status: "ok", ...result });
    } catch (err) {
      if (err instanceof GoogleMailTokenError && err.invalidGrant) {
        usersSkippedExpired += 1;
        results.push({ userId, status: "skipped_expired" });
        continue;
      }
      usersFailed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[mailPoll] scan failed for user ${userId}:`, message);
      results.push({ userId, status: "error", message });
    }
  }

  return { usersProcessed: userIds.length, usersFailed, usersSkippedExpired, results };
}
