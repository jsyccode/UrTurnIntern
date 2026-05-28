import type { Request, Response, NextFunction } from "express";
import { getUserFromAccessToken } from "./authService.js";
import type { AuthenticatedRequest } from "./authRequest.js";

// Express middleware applied to protected routes. It:
// 1. Extracts the `Authorization` header and parses the Bearer token.
// 2. Validates the token by delegating to `getUserFromAccessToken` which
//    calls Supabase to confirm the token is valid and returns a user DTO.
// 3. On success, it attaches `req.user` and `req.accessToken` and calls
//    `next()` so downstream handlers can operate as the authenticated user.
// 4. On failure, it responds with 401 and a helpful error.
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    // No Authorization header or wrong format -> reject.
    res.status(401).json({ error: "Missing or malformed Authorization header" });
    return;
  }

  const accessToken = header.slice("Bearer ".length).trim();
  if (!accessToken) {
    res.status(401).json({ error: "Empty bearer token" });
    return;
  }

  try {
    // Validate token and map to user. This is a remote validation via
    // the Supabase SDK (`auth.getUser`) performed inside `authService`.
    const user = await getUserFromAccessToken(accessToken);
    // Attach typed fields to the request so controllers can use `req.user`.
    (req as AuthenticatedRequest).user = user;
    (req as AuthenticatedRequest).accessToken = accessToken;
    next();
  } catch (error) {
    // Log a short preview of the token and the error for debugging (do
    // not log the full token in production logs).
    const tokenPreview = `${accessToken.slice(0, 20)}…(${accessToken.length} chars, ${accessToken.split(".").length} parts)`;
    console.error("[auth] token rejected:", tokenPreview, error);
    res.status(401).json({
      error: error instanceof Error ? error.message : "Unauthorized",
    });
  }
}
