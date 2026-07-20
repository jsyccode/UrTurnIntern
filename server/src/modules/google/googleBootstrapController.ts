import type { Response, NextFunction } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../auth/authRequest.js";
import { bootstrapGoogleConnections } from "./googleBootstrapService.js";
import { disconnectGoogleConnections } from "./googleDisconnectService.js";

// Sanity-check only — real validity is decided by Google when we exchange it.
const bootstrapSchema = z.object({
  providerRefreshToken: z.string().min(20),
});

// POST /api/google/bootstrap
// Called once, right after a "Continue with Google" sign-in that returned a
// `provider_refresh_token` on the client session. Never log the token — it
// is only ever persisted via saveMailConnection/saveConnection's
// encryptSecret path.
export async function bootstrapHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const { providerRefreshToken } = bootstrapSchema.parse(req.body);
    const result = await bootstrapGoogleConnections(req.user.id, providerRefreshToken);
    if (!result) {
      res.status(400).json({ error: "Invalid or expired Google refresh token" });
      return;
    }
    const bothFailed = result.gmail === "error" && result.calendar === "error";
    res.status(bothFailed ? 502 : 200).json(result);
  } catch (err) {
    next(err);
  }
}

// POST /api/google/disconnect
// The single disconnect entry point for the whole app (Notifications page
// only) — mirrors bootstrap by tearing down both connections together,
// since they were set up together from one combined consent.
export async function disconnectAllHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const result = await disconnectGoogleConnections(req.user.id);
    const bothFailed = result.gmail === "error" && result.calendar === "error";
    res.status(bothFailed ? 502 : 200).json(result);
  } catch (err) {
    next(err);
  }
}
