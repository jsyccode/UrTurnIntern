import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response, NextFunction } from "express";
import { requireAuth } from "./authMiddleware.js";

// Unit tests for the synchronous guard clauses in `requireAuth` — the paths
// that reject a request before ever calling out to Supabase. These do not
// exercise `getUserFromAccessToken` (which would require a real network call),
// only the header presence/shape validation that runs first.

function makeRes() {
  const res: { statusCode: number | null; body: unknown } & Partial<Response> = {
    statusCode: null,
    body: undefined,
  };
  res.status = ((code: number) => {
    res.statusCode = code;
    return res as Response;
  }) as Response["status"];
  res.json = ((payload: unknown) => {
    res.body = payload;
    return res as Response;
  }) as Response["json"];
  return res as Response & { statusCode: number | null; body: unknown };
}

function makeReq(headers: Record<string, string | undefined>): Request {
  return { headers } as unknown as Request;
}

describe("requireAuth", () => {
  it("rejects with 401 when the Authorization header is missing", async () => {
    const req = makeReq({});
    const res = makeRes();
    let nextCalled = false;
    await requireAuth(req, res, (() => {
      nextCalled = true;
    }) as NextFunction);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: "Missing or malformed Authorization header" });
    assert.equal(nextCalled, false);
  });

  it("rejects with 401 when the Authorization header doesn't start with 'Bearer '", async () => {
    const req = makeReq({ authorization: "Basic abc123" });
    const res = makeRes();
    await requireAuth(req, res, (() => {}) as NextFunction);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: "Missing or malformed Authorization header" });
  });

  it("rejects with 401 when the bearer token is empty/whitespace", async () => {
    const req = makeReq({ authorization: "Bearer    " });
    const res = makeRes();
    await requireAuth(req, res, (() => {}) as NextFunction);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: "Empty bearer token" });
  });
});
