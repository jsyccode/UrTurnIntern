import type { Request, Response, NextFunction } from "express";
import { getUserFromAccessToken } from "./authService.js";
import type { AuthenticatedRequest } from "./authRequest.js";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization header" });
    return;
  }

  const accessToken = header.slice("Bearer ".length).trim();
  if (!accessToken) {
    res.status(401).json({ error: "Empty bearer token" });
    return;
  }

  try {
    const user = await getUserFromAccessToken(accessToken);
    (req as AuthenticatedRequest).user = user;
    (req as AuthenticatedRequest).accessToken = accessToken;
    next();
  } catch (error) {
    const tokenPreview = `${accessToken.slice(0, 20)}…(${accessToken.length} chars, ${accessToken.split(".").length} parts)`;
    console.error("[auth] token rejected:", tokenPreview, error);
    res.status(401).json({
      error: error instanceof Error ? error.message : "Unauthorized",
    });
  }
}
