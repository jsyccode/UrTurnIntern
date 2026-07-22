import { refreshAccessToken } from "../googleCalendar/googleOAuthService.js";
import { establishCalendarConnection } from "../googleCalendar/googleCalendarController.js";
import { getGmailProfile } from "../googleMail/googleMailOAuthService.js";
import { establishMailConnection } from "../googleMail/googleMailNotificationService.js";

export type BootstrapResult = {
  gmail: "connected" | "error";
  calendar: "connected" | "error";
};

// Called from POST /api/google/bootstrap after a combined "Continue with
// Google" sign-in. Supabase's Google provider was configured with the SAME
// Google Cloud OAuth client this app already uses for Calendar/Gmail, and the
// client requested profile + gmail.readonly + calendar scopes in one consent
// screen — so the single `providerRefreshToken` Supabase hands back is valid
// for BOTH APIs. This turns that one token into BOTH a Gmail connection and a
// Calendar connection, so the user never has to click "Connect" twice.
//
// Step 1 (the token exchange) is NOT per-feature fault tolerant: if the
// refresh token itself is bad there is nothing to save on either side, so the
// caller gets `null` back and the controller responds 400. Steps 2/3 ARE
// independent — one feature failing (e.g. a scope Google didn't grant) must
// not stop the other from being saved.
export async function bootstrapGoogleConnections(
  userId: string,
  providerRefreshToken: string
): Promise<BootstrapResult | null> {
  let accessToken: string;
  try {
    const tokens = await refreshAccessToken(providerRefreshToken);
    accessToken = tokens.access_token;
  } catch (err) {
    console.error(
      `[googleBootstrap] initial token exchange failed for user ${userId}:`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }

  let gmail: "connected" | "error" = "error";
  try {
    const profile = await getGmailProfile(accessToken);
    await establishMailConnection({
      userId,
      refreshToken: providerRefreshToken,
      accessToken,
      emailAddress: profile.emailAddress,
    });
    gmail = "connected";
  } catch (err) {
    console.error(
      `[googleBootstrap] Gmail connection failed for user ${userId}:`,
      err instanceof Error ? err.message : String(err)
    );
    gmail = "error";
  }

  let calendar: "connected" | "error" = "error";
  try {
    await establishCalendarConnection(userId, providerRefreshToken, accessToken);
    calendar = "connected";
  } catch (err) {
    console.error(
      `[googleBootstrap] Calendar connection failed for user ${userId}:`,
      err instanceof Error ? err.message : String(err)
    );
    calendar = "error";
  }

  return { gmail, calendar };
}
