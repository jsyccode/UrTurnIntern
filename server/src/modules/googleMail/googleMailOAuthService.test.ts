import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildMailAuthUrl } from "./googleMailOAuthService.js";

// Unit tests for the Gmail consent URL builder. Run with the built-in Node
// test runner: `npm test`. Relies on GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET /
// GOOGLE_GMAIL_REDIRECT_URI already being set in server/.env for local dev.

describe("buildMailAuthUrl", () => {
  it("forces the account picker while still requesting consent", () => {
    const url = new URL(buildMailAuthUrl("state-1"));
    assert.equal(url.searchParams.get("prompt"), "select_account consent");
  });

  it("does not request cross-feature granted scopes", () => {
    const url = buildMailAuthUrl("state-1");
    assert.ok(!url.includes("include_granted_scopes"));
  });

  it("omits login_hint when no email is provided", () => {
    const url = new URL(buildMailAuthUrl("state-1"));
    assert.equal(url.searchParams.has("login_hint"), false);
  });

  it("includes login_hint when an email is provided", () => {
    const url = new URL(buildMailAuthUrl("state-1", "person@example.com"));
    assert.equal(url.searchParams.get("login_hint"), "person@example.com");
  });
});
