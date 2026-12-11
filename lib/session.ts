import { SignJWT, jwtVerify } from "jose";

/**
 * Session handling for the single-user login.
 *
 * Sessions are HS256-signed JWTs in an httpOnly cookie. The token carries a
 * fingerprint of APP_USER_ID + APP_PASSWORD, so changing either env var
 * logs out every device.
 *
 * No `server-only` import here: this module is also used by proxy.ts.
 */

export const SESSION_COOKIE = "tracker_session";

const THIRTY_DAYS = 60 * 60 * 24 * 30;
const TWELVE_HOURS = 60 * 60 * 12;

function secretKey(): Uint8Array<ArrayBuffer> {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

/**
 * HMAC (keyed with SESSION_SECRET) of the login ID and password. JWT payloads
 * are readable, so a plain hash here would let anyone holding a token try to
 * crack the password offline. Without the secret this value reveals nothing.
 */
async function credentialFingerprint(): Promise<string> {
  const material = `fingerprint|${process.env.APP_USER_ID ?? ""}\u0000${process.env.APP_PASSWORD ?? ""}`;
  const key = await crypto.subtle.importKey("raw", secretKey(), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(material));
  return Array.from(new Uint8Array(mac).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSessionToken(remember: boolean): Promise<{ token: string; maxAge: number }> {
  const maxAge = remember ? THIRTY_DAYS : TWELVE_HOURS;
  const token = await new SignJWT({ v: await credentialFingerprint() })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("owner")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAge)
    .sign(secretKey());
  return { token, maxAge };
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return payload.sub === "owner" && payload.v === (await credentialFingerprint());
  } catch {
    return false;
  }
}

/*
 * Mobile app tokens. Same secret and credential fingerprint, but a different
 * subject, so a mobile bearer token is never accepted as a web cookie and a
 * stolen web cookie is never accepted as a mobile token.
 */
const MOBILE_DAYS = 60 * 60 * 24 * 30;

export async function createMobileToken(remember = true): Promise<{ token: string; expiresIn: number }> {
  const ttl = remember ? MOBILE_DAYS : TWELVE_HOURS;
  const token = await new SignJWT({ v: await credentialFingerprint() })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("owner-mobile")
    .setAudience("reachify-mobile")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .sign(secretKey());
  return { token, expiresIn: ttl };
}

export async function verifyMobileToken(authorization: string | null): Promise<boolean> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!m) return false;
  try {
    const { payload } = await jwtVerify(m[1], secretKey(), { algorithms: ["HS256"], audience: "reachify-mobile" });
    return payload.sub === "owner-mobile" && payload.v === (await credentialFingerprint());
  } catch {
    return false;
  }
}

/*
 * Customer sessions (lib/accounts.ts writes them). proxy.ts only checks the
 * signature here, to let the request through to the app; whether the account
 * still exists, its password wasn't reset and it has paid is checked on the
 * server for every page and action (lib/tenant.ts).
 */
export const ACCOUNT_COOKIE_NAME = "yl_account";

export async function accountCookieLooksValid(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], audience: "yearlong-account" });
    return typeof payload.sub === "string";
  } catch {
    return false;
  }
}
