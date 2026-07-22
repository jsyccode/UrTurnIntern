import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  parseGmailMessage,
  processWithIsolation,
  isDuplicateThreadEvent,
  hasUnresolvedSuggestion,
  type ExistingNotificationSignal,
} from "./googleMailNotificationService.js";
import type { GmailMessage, GmailMessagePart } from "./googleMailOAuthService.js";

function toBase64Url(text: string): string {
  return Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function toBase64UrlFromEncoding(text: string, encoding: BufferEncoding): string {
  return Buffer.from(text, encoding)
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

  test("skips attachment parts (a filename set) when collecting body text", () => {
    const payload: GmailMessagePart = {
      mimeType: "multipart/mixed",
      headers: [],
      parts: [
        { mimeType: "text/plain", body: { data: toBase64Url("Real message content") } },
        {
          mimeType: "text/plain",
          filename: "notes.txt",
          body: { data: toBase64Url("Attachment content that should be ignored") },
        },
      ],
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, "Real message content");
  });

  test("decodes a part declaring an ISO-8859-1 charset using that charset, not UTF-8", () => {
    const payload: GmailMessagePart = {
      mimeType: "text/plain",
      headers: [{ name: "Content-Type", value: 'text/plain; charset="ISO-8859-1"' }],
      body: { data: toBase64UrlFromEncoding("café", "latin1") },
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, "café");
  });

  test("falls back to UTF-8 when no charset is declared", () => {
    const payload: GmailMessagePart = {
      mimeType: "text/plain",
      headers: [],
      body: { data: toBase64Url("café") },
    };
    const parsed = parseGmailMessage(message({ payload }));
    assert.equal(parsed.bodyText, "café");
  });
});

describe("processWithIsolation", () => {
  test("counts created/skipped correctly when every candidate succeeds", async () => {
    const result = await processWithIsolation(
      ["a", "b", "c"],
      async (candidate) => (candidate === "b" ? "created" : "skipped"),
      () => {}
    );
    assert.deepEqual(result, { scanned: 3, created: 1, skipped: 2, errored: 0 });
  });

  test("a poison-pill candidate in the middle doesn't stop the ones after it", async () => {
    const processed: string[] = [];
    const result = await processWithIsolation(
      ["a", "poison", "c"],
      async (candidate) => {
        processed.push(candidate);
        if (candidate === "poison") throw new Error("simulated classify failure");
        return "created";
      },
      () => {}
    );
    // Both "a" and "c" were actually attempted — the poison one in between
    // didn't stop the loop from reaching "c".
    assert.deepEqual(processed, ["a", "poison", "c"]);
    assert.deepEqual(result, { scanned: 2, created: 2, skipped: 0, errored: 1 });
  });

  test("reports the failing candidate and its error via onError", async () => {
    const errors: Array<{ candidate: string; err: unknown }> = [];
    await processWithIsolation(
      ["ok", "bad"],
      async (candidate) => {
        if (candidate === "bad") throw new Error("boom");
        return "skipped";
      },
      (candidate, err) => errors.push({ candidate, err })
    );
    assert.equal(errors.length, 1);
    assert.equal(errors[0].candidate, "bad");
    assert.equal((errors[0].err as Error).message, "boom");
  });
});

function signal(overrides: Partial<ExistingNotificationSignal>): ExistingNotificationSignal {
  return {
    gmailThreadId: "thread-1",
    kind: "interview",
    applicationId: null,
    suggestedStatus: null,
    suggestionResolution: null,
    ...overrides,
  };
}

describe("isDuplicateThreadEvent", () => {
  test("returns false when the thread has no existing notification", () => {
    assert.equal(isDuplicateThreadEvent([], "thread-1", "interview"), false);
  });

  test("returns true when the same thread already has a notification of the same kind", () => {
    const existing = [signal({ gmailThreadId: "thread-1", kind: "interview" })];
    assert.equal(isDuplicateThreadEvent(existing, "thread-1", "interview"), true);
  });

  test("returns false when the same thread's existing notification is a different kind", () => {
    const existing = [signal({ gmailThreadId: "thread-1", kind: "recruiter_reply" })];
    assert.equal(isDuplicateThreadEvent(existing, "thread-1", "interview"), false);
  });

  test("returns false for a different thread with the same kind", () => {
    const existing = [signal({ gmailThreadId: "thread-2", kind: "interview" })];
    assert.equal(isDuplicateThreadEvent(existing, "thread-1", "interview"), false);
  });
});

describe("hasUnresolvedSuggestion", () => {
  test("returns false when there is no existing suggestion for this application/status", () => {
    assert.equal(hasUnresolvedSuggestion([], "app-1", "interview"), false);
  });

  test("returns true when an unresolved suggestion for the same application/status exists", () => {
    const existing = [
      signal({ applicationId: "app-1", suggestedStatus: "interview", suggestionResolution: null }),
    ];
    assert.equal(hasUnresolvedSuggestion(existing, "app-1", "interview"), true);
  });

  test("returns false once the existing suggestion has been resolved", () => {
    const existing = [
      signal({ applicationId: "app-1", suggestedStatus: "interview", suggestionResolution: "accepted" }),
    ];
    assert.equal(hasUnresolvedSuggestion(existing, "app-1", "interview"), false);
  });

  test("returns false for the same application but a different suggested status", () => {
    const existing = [
      signal({ applicationId: "app-1", suggestedStatus: "oa", suggestionResolution: null }),
    ];
    assert.equal(hasUnresolvedSuggestion(existing, "app-1", "interview"), false);
  });
});
