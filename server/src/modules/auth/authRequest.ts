import type { Request } from "express";
import type { AuthUserDto } from "./authTypes.js";

// Augmented Express Request used by protected routes.
// `requireAuth` attaches `user` and `accessToken` so downstream handlers can
// access the authenticated user's id and use the token if needed.
export interface AuthenticatedRequest extends Request {
  user: AuthUserDto;
  accessToken: string;
}
