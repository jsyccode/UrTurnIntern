import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { encryptSecret, decryptSecret } from "./tokenCrypto.js";

// Unit tests for the AES-256-GCM secret encryption helpers. Relies on
// TOKEN_ENCRYPTION_KEY already being set in server/.env for local dev (same
// assumption other tests in this repo make about .env-backed config, e.g.
// googleCalendar/googleOAuthService.test.ts). No network calls.

describe("encryptSecret / decryptSecret", () => {
  it("round-trips a plaintext string", () => {
    const plaintext = "1//0some-refresh-token-value";
    const encrypted = encryptSecret(plaintext);
    assert.equal(decryptSecret(encrypted), plaintext);
  });

  it("round-trips an empty string", () => {
    const encrypted = encryptSecret("");
    assert.equal(decryptSecret(encrypted), "");
  });

  it("produces output in iv:authTag:ciphertext base64 form", () => {
    const encrypted = encryptSecret("hello");
    const parts = encrypted.split(":");
    assert.equal(parts.length, 3);
    for (const part of parts) {
      assert.doesNotThrow(() => Buffer.from(part, "base64"));
    }
  });

  it("produces a different ciphertext each time (random IV) even for the same plaintext", () => {
    const a = encryptSecret("same-value");
    const b = encryptSecret("same-value");
    assert.notEqual(a, b);
    // But both still decrypt to the original value.
    assert.equal(decryptSecret(a), "same-value");
    assert.equal(decryptSecret(b), "same-value");
  });

  it("throws on a malformed payload (missing parts)", () => {
    assert.throws(() => decryptSecret("onlyonepart"), /Malformed encrypted secret/);
    assert.throws(() => decryptSecret("two:parts"), /Malformed encrypted secret/);
  });

  it("throws when the auth tag has been tampered with", () => {
    const encrypted = encryptSecret("tamper-test");
    const [iv, tag, data] = encrypted.split(":");
    const tamperedTag = Buffer.from(tag, "base64");
    tamperedTag[0] ^= 0xff;
    const tampered = [iv, tamperedTag.toString("base64"), data].join(":");
    assert.throws(() => decryptSecret(tampered));
  });

  it("throws when the ciphertext has been tampered with", () => {
    const encrypted = encryptSecret("tamper-test-2");
    const [iv, tag, data] = encrypted.split(":");
    const tamperedData = Buffer.from(data, "base64");
    tamperedData[0] ^= 0xff;
    const tampered = [iv, tag, tamperedData.toString("base64")].join(":");
    assert.throws(() => decryptSecret(tampered));
  });
});
