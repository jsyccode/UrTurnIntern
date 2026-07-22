import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseGmailMessage } from "./googleMailNotificationService.js";
import type { GmailMessage, GmailMessagePart } from "./googleMailOAuthService.js";

function toBase64Url(text: string): string {
  return Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function message(overrides: Partial<GmailMessage>): GmailMessage {
  return {
    id: "msg-1",
    threadId: "thread-1",
    ...overrides,
  };
}

describe("parseGmailMessage", () => {
  test("extracts sender, subject, and plain-text body from headers and payload", () => {
    const payload: GmailMessagePart = {
      mimeType: "text/plain",
      headers: [
        { name: "From", value: "recruiter@acme.com" },
        { name: "Subject", value: "Your interview is confirmed" },
      ],
      body: { data: toBase64Url("We'd like to confirm your interview.") },
    };
    const parsed = parseGmailMessage(message({ payload, snippet: "snippet text" }));

    assert.equal(parsed.sender, "recruiter@acme.com");
    assert.equal(parsed.subject, "Your interview is confirmed");
    assert.equal(parsed.bodyText, "We'd like to confirm your interview.");
  });

  test("defaults subject to '(No subject)' when the header is missing", () => {
    const parsed = parseGmailMessage(message({ payload: { headers: [] } }));
    assert.equal(parsed.subject, "(No subject)");
  });

  test("returns a null sender when the From header is absent", () => {
    const parsed = parseGmailMessage(message({ payload: { headers: [] } }));
    assert.equal(parsed.sender, null);
  });

  test("header lookup is case-insensitive", () => {
    const payload: GmailMessagePart = {
      headers: [{ name: "from", value: "hr@acme.com" }],
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.sender, "hr@acme.com");
  });

  test("falls back to converted HTML text when there is no text/plain part", () => {
    const payload: GmailMessagePart = {
      mimeType: "text/html",
      headers: [],
      body: {
        data: toBase64Url(
          "<p>Congratulations &amp; welcome!</p><br><p>Team &lt;Acme&gt;</p>"
        ),
      },
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, "Congratulations & welcome! Team <Acme>");
  });

  test("falls back to the snippet when there is no body at all", () => {
    const parsed = parseGmailMessage(
      message({ payload: { headers: [] }, snippet: "Just the snippet" })
    );
    assert.equal(parsed.bodyText, "Just the snippet");
  });

  test("collects text/plain content from nested multipart parts", () => {
    const payload: GmailMessagePart = {
      mimeType: "multipart/alternative",
      headers: [],
      parts: [
        {
          mimeType: "multipart/mixed",
          parts: [{ mimeType: "text/plain", body: { data: toBase64Url("Nested body text") } }],
        },
      ],
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, "Nested body text");
  });

  test("decodes base64url data containing both - and _ characters", () => {
    // Chosen so the underlying base64 (before urlsafe substitution) contains
    // both '+' and '/', exercising both replacements in decodeBase64Url.
    const raw = "ûÿûÿ internship offer";
    const payload: GmailMessagePart = {
      mimeType: "text/plain",
      headers: [],
      body: { data: toBase64Url(raw) },
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, raw);
  });

  test("parses a valid internalDate into an ISO receivedAt", () => {
    const parsed = parseGmailMessage(
      message({ payload: { headers: [] }, internalDate: "1700000000000" })
    );
    assert.equal(parsed.receivedAt, new Date(1700000000000).toISOString());
  });

  test("returns a null receivedAt when internalDate is missing", () => {
    const parsed = parseGmailMessage(message({ payload: { headers: [] } }));
    assert.equal(parsed.receivedAt, null);
  });

  test("returns a null receivedAt when internalDate is not a finite number", () => {
    const parsed = parseGmailMessage(
      message({ payload: { headers: [] }, internalDate: "not-a-number" })
    );
    assert.equal(parsed.receivedAt, null);
  });
});
