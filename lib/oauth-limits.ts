import "server-only";
import { PENDING_TTL_MS } from "./oauth";
import { db } from "./supabase";
import { attemptKey, readAttempts, writeAttempt, type AttemptRow } from "./throttle";

/*
 * /api/oauth/register takes no credentials — that is what RFC 7591 is — so it
 * is the one endpoint a stranger can write to. Three limits keep that from
 * being useful: per IP, globally, and a cap on registrations that were never
 * approved. Counters live in the same `login_attempts` table the login and
 * the booking captcha use, under the `oauth:` prefix.
 */

const IP_LIMIT = 5;
const IP_WINDOW_MIN = 60;
const GLOBAL_LIMIT = 30;
const GLOBAL_WINDOW_MIN = 24 * 60;
const PENDING_CAP = 50;

const GLOBAL_KEY = "oauth:global";

export type LimitVerdict = { ok: true } | { ok: false; retryAfter: number };

function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

function count(row: AttemptRow | undefined, key: string, windowMin: number, now: number): AttemptRow {
  const fresh: AttemptRow = { key, failures: 0, window_start: new Date(now).toISOString(), locked_until: null };
  if (!row) return fresh;
  if (now - Date.parse(row.window_start) > windowMin * 60_000) return fresh;
  return row;
}

/**
 * Counts this registration attempt and says whether it may proceed. Being
 * over a limit answers 429 with Retry-After rather than an OAuth error, so a
 * well-behaved client backs off instead of retrying in a loop.
 */
export async function allowRegistration(req: Request): Promise<LimitVerdict> {
  const now = Date.now();
  const ipKey = attemptKey("oauth:", clientIp(req));
  const rows = await readAttempts([ipKey, GLOBAL_KEY]);

  const ip = count(rows.get(ipKey), ipKey, IP_WINDOW_MIN, now);
  const global = count(rows.get(GLOBAL_KEY), GLOBAL_KEY, GLOBAL_WINDOW_MIN, now);
  ip.failures += 1;
  global.failures += 1;

  const ipOver = ip.failures > IP_LIMIT;
  const globalOver = global.failures > GLOBAL_LIMIT;
  const ipUntil = Date.parse(ip.window_start) + IP_WINDOW_MIN * 60_000;
  const globalUntil = Date.parse(global.window_start) + GLOBAL_WINDOW_MIN * 60_000;
  if (ipOver) ip.locked_until = new Date(ipUntil).toISOString();
  if (globalOver) global.locked_until = new Date(globalUntil).toISOString();
  await Promise.all([writeAttempt(ip), writeAttempt(global)]);

  if (!ipOver && !globalOver) return { ok: true };
  const until = ipOver ? ipUntil : globalUntil;
  return { ok: false, retryAfter: Math.max(1, Math.ceil((until - now) / 1000)) };
}

/**
 * Refuses a registration when too many apps are already waiting to be
 * approved. Unapproved rows are deleted after PENDING_TTL_MS, so this only
 * bites during a flood.
 */
export async function pendingClientsFull(): Promise<boolean> {
  const { count: pending, error } = await db().from("oauth_clients")
    .select("id", { count: "exact", head: true })
    .is("approved_at", null)
    .gt("created_at", new Date(Date.now() - PENDING_TTL_MS).toISOString());
  if (error) return false;
  return (pending ?? 0) >= PENDING_CAP;
}

/** How many apps registered but were never approved, for the Settings card. */
export async function pendingClientCount(): Promise<number> {
  const { count: pending } = await db().from("oauth_clients")
    .select("id", { count: "exact", head: true })
    .is("approved_at", null);
  return pending ?? 0;
}
