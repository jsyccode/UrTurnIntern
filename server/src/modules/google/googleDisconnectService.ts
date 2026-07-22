import { disconnectCalendarConnection } from "../googleCalendar/googleCalendarController.js";
import { disconnectMailConnection } from "../googleMail/googleMailConnectionService.js";

export type DisconnectResult = {
  gmail: "disconnected" | "error";
  calendar: "disconnected" | "error";
};

// Called from POST /api/google/disconnect. Mirrors bootstrapGoogleConnections:
// one action disconnects BOTH Gmail and Calendar, since they were established
// together from a single combined consent and are presented to the user as
// one "Google connection", not two. Fault tolerant per feature — one failing
// must not stop the other, same as bootstrap.
export async function disconnectGoogleConnections(userId: string): Promise<DisconnectResult> {
  let gmail: "disconnected" | "error" = "error";
  try {
    await disconnectMailConnection(userId);
    gmail = "disconnected";
  } catch (err) {
    console.error(
      `[googleDisconnect] Gmail disconnect failed for user ${userId}:`,
      err instanceof Error ? err.message : String(err)
    );
    gmail = "error";
  }

  let calendar: "disconnected" | "error" = "error";
  try {
    await disconnectCalendarConnection(userId);
    calendar = "disconnected";
  } catch (err) {
    console.error(
      `[googleDisconnect] Calendar disconnect failed for user ${userId}:`,
      err instanceof Error ? err.message : String(err)
    );
    calendar = "error";
  }

  return { gmail, calendar };
}
