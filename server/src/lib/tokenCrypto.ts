import crypto from "node:crypto";
import { env } from "../config/env.js";

// AES-256-GCM encryption for secrets at rest (the Google OAuth refresh token).
// The key comes from TOKEN_ENCRYPTION_KEY: a 32-byte value as 64 hex chars.
// Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

const ALGORITHM = "aes-256-gcm";

function getKey(): Buffer {
  const hex = env.TOKEN_ENCRYPTION_KEY;
  if (!hex) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not set");
  }
  const key = Buffer.from(hex, "hex");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex characters)");
  }
  return key;
}

// Returns `iv:authTag:ciphertext`, each part base64-encoded.
export function encryptSecret(plaintext: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptSecret(payload: string): string {
  const key = getKey();
  const parts = payload.split(":");
  const [ivB64, tagB64, dataB64] = parts;
  // Note: check part *count*, not truthiness — an empty-string plaintext
  // legitimately produces an empty ciphertext segment (`"iv:tag:"`), which
  // `!dataB64` would wrongly reject as malformed.
  if (parts.length !== 3 || ivB64 === undefined || tagB64 === undefined || dataB64 === undefined) {
    throw new Error("Malformed encrypted secret");
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
