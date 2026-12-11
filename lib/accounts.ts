import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { db, must } from "./supabase";
import { attemptKey, readAttempts, writeAttempt } from "./throttle";

/**
 * Yearlong customer accounts: email + password, kept apart from the owner
 * login (lib/session.ts). A customer session never opens the tracker itself:
 * it uses its own cookie, subject and audience.
 *
 * Basic for now: no email verification or password reset yet.
 */

export const ACCOUNT_COOKIE = "yl_account";
const AUDIENCE = "yearlong-account";
const SESSION_DAYS = 30;

export interface Account {
  id: string;
  email: string;
  name: string | null;
  paddle_customer_id: string | null;
  created_at: string;
}

const ACCOUNT_COLUMNS = "id,email,name,paddle_customer_id,created_at";

// ── Passwords (scrypt) ──────────────────────────────────────────────

const SCRYPT = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 32;

function scrypt(password: string, salt: Buffer, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize("NFKC"), salt, KEY_LEN, { ...opts, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = await scrypt(password, Buffer.from(salt, "base64"), { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

/** A real hash to compare against when the email is unknown, so timing doesn't reveal which emails exist. */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  return (dummyHash ??= hashPassword(randomBytes(16).toString("hex")));
}

// ── Input rules ─────────────────────────────────────────────────────

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

export function normalizeEmail(raw: unknown): string | null {
  const email = String(raw ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

// ── Database ────────────────────────────────────────────────────────

export async function findAccountByEmail(email: string): Promise<(Account & { password_hash: string }) | null> {
  const rows = must<(Account & { password_hash: string })[]>(
    await db().from("accounts").select(`${ACCOUNT_COLUMNS},password_hash`).eq("email", email).limit(1),
  );
  return rows[0] ?? null;
}

export async function getAccount(id: string): Promise<Account | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rows = must<Account[]>(await db().from("accounts").select(ACCOUNT_COLUMNS).eq("id", id).limit(1));
  return rows[0] ?? null;
}

/** Creates the account. Returns null when the email is already taken. */
export async function createAccount(email: string, password: string, name: string | null): Promise<Account | null> {
  const res = await db()
    .from("accounts")
    .insert({ email, name, password_hash: await hashPassword(password) })
    .select(ACCOUNT_COLUMNS)
    .single();
  if (res.error?.code === "23505") return null;
  return must<Account>(res);
}

export async function touchLogin(id: string): Promise<void> {
  await db().from("accounts").update({ last_login_at: new Date().toISOString() }).eq("id", id);
}

export async function setPaddleCustomer(id: string, customerId: string): Promise<void> {
  must(await db().from("accounts").update({ paddle_customer_id: customerId }).eq("id", id));
}

// ── Session cookie ──────────────────────────────────────────────────

function secretKey(): Uint8Array<ArrayBuffer> {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return new TextEncoder().encode(secret);
}

export async function startAccountSession(accountId: string): Promise<void> {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(accountId)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAge)
    .sign(secretKey());
  (await cookies()).set(ACCOUNT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function endAccountSession(): Promise<void> {
  (await cookies()).delete(ACCOUNT_COOKIE);
}

/** The signed-in customer, or null. Also null if the account was deleted. */
export async function currentAccount(): Promise<Account | null> {
  const token = (await cookies()).get(ACCOUNT_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"], audience: AUDIENCE });
    return payload.sub ? await getAccount(payload.sub) : null;
  } catch {
    return null;
  }
}

// ── Throttling (shared login_attempts table, prefixes acct: and acctsu:) ──

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

/**
 * A fixed-window counter per IP. `check` returns seconds until allowed again
 * (0 = allowed); `hit` counts one more and returns the same.
 */
async function windowCounter(prefix: string, limit: number, windowMin: number) {
  const key = attemptKey(prefix, await clientIp());
  const now = Date.now();
  const row = (await readAttempts([key])).get(key);
  const fresh = !row || now - Date.parse(row.window_start) > windowMin * 60_000;
  const current = fresh ? { key, failures: 0, window_start: new Date(now).toISOString(), locked_until: null } : row;
  const wait = () => Math.max(0, Math.ceil((Date.parse(current.window_start) + windowMin * 60_000 - now) / 1000));
  return {
    check: () => (current.failures >= limit ? wait() : 0),
    hit: async () => {
      current.failures += 1;
      await writeAttempt(current);
      return current.failures >= limit ? wait() : 0;
    },
    clear: async () => writeAttempt({ ...current, failures: 0 }),
  };
}

/** Wrong passwords: 10 per IP per 15 minutes. */
export const signInLimiter = () => windowCounter("acct:", 10, 15);
/** New accounts: 5 per IP per hour. */
export const signUpLimiter = () => windowCounter("acctsu:", 5, 60);
