import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "../modules/auth/authRequest.js";

// Wraps an async route handler so that a thrown error or rejected promise is
// forwarded to Express's error-handling middleware via `next`, instead of
// being swallowed. Also casts `req` to `AuthenticatedRequest` for handlers
// mounted behind `requireAuth`, which attaches `user`/`accessToken`.
export const asyncHandler =
  (
    handler: (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ) => Promise<unknown>
  ) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req as AuthenticatedRequest, res, next);
