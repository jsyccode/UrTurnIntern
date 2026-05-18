import type { Request, Response, NextFunction } from "express";
import { supabaseAdmin } from "./supabase";

declare module "express-serve-static-core" {
  interface Request {
    user?: { id: string; email?: string };
  }
}

export async function requireUser(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) {
    res.status(401).json({ error: "missing bearer token" });
    return;
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    res.status(401).json({ error: "invalid token" });
    return;
  }

  req.user = { id: data.user.id, email: data.user.email };
  next();
}
