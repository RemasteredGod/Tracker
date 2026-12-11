import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { db } from "./supabase";

/*
 * Login brute-force protection, stored in Supabase so it holds across
 * Vercel's many short-lived server instances.
 *  - Per IP: after 5 failures, locked for 1, 2, 4 … up to 60 minutes.
 *  - Global: more than 100 failures in 15 minutes (a spread-out attack)
 *    locks every login for 15 minutes.
 * If the table isn't there yet, an in-memory fallback is used (weaker).
 */
const IP_FREE_FAILURES = 5;
const IP_MAX_LOCK_MIN = 60;
const GLOBAL_LIMIT = 100;
const GLOBAL_WINDOW_MIN = 15;

interface Row { key: string; failures: number; window_start: string; locked_until: string | null }

/**
 * One row of the shared `login_attempts` counter table. Key prefixes in use:
 * `ip:` and `global` (login), `acct:`, `acctsu:`, `acctfg:` and `acctml:` (customer sign-in, sign-up, forgot password and account emails, lib/accounts.ts), `book:` (booking captcha), `oauth:` (client
 * registration). A new caller must pick a prefix that can't collide.
 */
export type AttemptRow = Row;

const memory = new Map<string, Row>();

/** Hashes a value into a counter key, salted with SESSION_SECRET. */
export function attemptKey(prefix: string, value: string): string {
  const salt = process.env.SESSION_SECRET ?? "";
  return `${prefix}${createHash("sha256").update(`${salt}|${prefix}|${value}`).digest("hex").slice(0, 32)}`;
}

async function clientKey(): Promise<string> {
  const h = await headers();
  // Vercel sets x-forwarded-for; the first entry is the client.
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
  const salt = process.env.SESSION_SECRET ?? "";
  return `ip:${createHash("sha256").update(`${salt}|${ip}`).digest("hex").slice(0, 32)}`;
}

export async function readAttempts(keys: string[]): Promise<Map<string, Row>> {
  try {
    const { data, error } = await db().from("login_attempts").select("key,failures,window_start,locked_until").in("key", keys);
    if (error) throw error;
    return new Map((data as Row[]).map((r) => [r.key, r]));
  } catch {
    return new Map(keys.flatMap((k) => (memory.has(k) ? [[k, memory.get(k)!] as const] : [])));
  }
}

export async function writeAttempt(row: Row): Promise<void> {
  memory.set(row.key, row);
  try {
    await db().from("login_attempts").upsert(row, { onConflict: "key" });
  } catch {}
}

const read = readAttempts;
const write = writeAttempt;

/** Seconds until this client may try again, or 0. */
export async function loginLockedFor(): Promise<number> {
  const key = await clientKey();
  const rows = await read([key, "global"]);
  const now = Date.now();
  const until = Math.max(
    ...[rows.get(key), rows.get("global")].map((r) => (r?.locked_until ? Date.parse(r.locked_until) : 0)),
  );
  return until > now ? Math.ceil((until - now) / 1000) : 0;
}

/** Record a failed attempt; returns the lock (seconds) now in force for this client. */
export async function recordLoginFailure(): Promise<number> {
  const key = await clientKey();
  const rows = await read([key, "global"]);
  const now = Date.now();

  const ip = rows.get(key) ?? { key, failures: 0, window_start: new Date(now).toISOString(), locked_until: null };
  ip.failures += 1;
  if (ip.failures >= IP_FREE_FAILURES) {
    const minutes = Math.min(2 ** (ip.failures - IP_FREE_FAILURES), IP_MAX_LOCK_MIN);
    ip.locked_until = new Date(now + minutes * 60_000).toISOString();
  }
  await write(ip);

  const g = rows.get("global") ?? { key: "global", failures: 0, window_start: new Date(now).toISOString(), locked_until: null };
  if (now - Date.parse(g.window_start) > GLOBAL_WINDOW_MIN * 60_000) {
    g.failures = 0;
    g.window_start = new Date(now).toISOString();
  }
  g.failures += 1;
  if (g.failures > GLOBAL_LIMIT) g.locked_until = new Date(now + GLOBAL_WINDOW_MIN * 60_000).toISOString();
  await write(g);

  return ip.locked_until ? Math.max(0, Math.ceil((Date.parse(ip.locked_until) - now) / 1000)) : 0;
}

export async function clearLoginFailures(): Promise<void> {
  const key = await clientKey();
  memory.delete(key);
  try {
    await db().from("login_attempts").delete().eq("key", key);
  } catch {}
}
