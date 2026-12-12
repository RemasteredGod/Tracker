import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

/**
 * Encryption for calendar tokens and secret iCal links at rest: AES-256-GCM with the key in CALENDAR_TOKEN_KEY
 * (32 random bytes, as 64 hex characters or base64: `openssl rand -base64 32`).
 *
 * Stored form: "v1.<iv>.<tag>.<ciphertext>" (base64url). `aad` binds the value to its owner, so a value copied
 * into another user's row does not decrypt. Never log a plaintext or a ciphertext.
 */

/** The key, or null when it is missing or the wrong size (the feature then reports "not available yet"). */
export function calendarKey(): Buffer | null {
  const raw = process.env.CALENDAR_TOKEN_KEY?.trim();
  if (!raw) return null;
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

function need(): Buffer {
  const key = calendarKey();
  if (!key) throw new Error("CALENDAR_TOKEN_KEY is missing or is not 32 bytes.");
  return key;
}

export function encryptSecret(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", need(), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** Throws when the value was changed, belongs to someone else, or the key changed. */
export function decryptSecret(stored: string, aad: string): string {
  const [v, iv, tag, ct] = stored.split(".");
  if (v !== "v1" || !iv || !tag || ct === undefined) throw new Error("Unreadable stored secret.");
  const d = createDecipheriv("aes-256-gcm", need(), Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

/** Stable fingerprint of a link, to refuse the same one twice without storing it in the clear. */
export function fingerprint(value: string): string {
  const key = need();
  return createHmac("sha256", key).update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}
