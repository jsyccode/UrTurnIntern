import type { Request } from "express";
import type { AuthUserDto } from "./authTypes.js";

export interface AuthenticatedRequest extends Request {
  user: AuthUserDto;
  accessToken: string;
}
