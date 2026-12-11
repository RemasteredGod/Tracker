import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { addDays, appTimeZone, zoned, type ISODate } from "./dates";
import { db } from "./supabase";
import { ownerCtx, ownerDb } from "./tenant";

/*
 * "Book a slot" on the public landing page.
 *
 * Abuse protection (see SECURITY.md):
 *  - Captcha on every booking: Cloudflare Turnstile when TURNSTILE_SITE_KEY and
 *    TURNSTILE_SECRET_KEY are set, otherwise a built-in signed arithmetic
 *    challenge plus a honeypot field and a minimum fill time.
 *  - The client IP is stored with each booking (and a salted hash of it).
 *    Per IP: 2 bookings per 24 h and 1 upcoming booking. Globally: 20 per 24 h.
 *  - Failed captchas are counted per IP in login_attempts (key "book:<hash>");
 *    10 failures lock that IP out of booking for an hour.
 */

export const SLOT_MIN = 30;
/** A slot must start at least this far in the future. */
export const LEAD_MIN = 60;
/** Visitors can see today plus this many days ahead. */
export const DAYS_AHEAD = 13;

export const LIMITS = {
  perIpPerDay: 2,
  perIpUpcoming: 1,
  globalPerDay: 20,
  captchaFailures: 10,
  captchaLockMin: 60,
} as const;

export interface Interval { start: number; end: number }

/** Booking hours from BOOKING_HOURS ("10-18", app timezone). "off" disables booking. */
export function bookingHours(): Interval | null {
  const raw = (process.env.BOOKING_HOURS ?? "10-18").trim().toLowerCase();
  if (raw === "off" || raw === "") return null;
  const m = /^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/.exec(raw);
  if (!m) return { start: 10 * 60, end: 18 * 60 };
  const start = Number(m[1]) * 60 + Number(m[2] ?? 0);
  const end = Number(m[3]) * 60 + Number(m[4] ?? 0);
  if (start < 0 || end > 1440 || end - start < SLOT_MIN) return { start: 10 * 60, end: 18 * 60 };
  return { start, end };
}

/** The days a visitor may view and book: today … today + DAYS_AHEAD. */
export function bookableDays(today: ISODate): ISODate[] {
  return Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(today, i));
}

/** Free slot start minutes on `day`, given busy intervals that day. */
export function freeSlots(day: ISODate, today: ISODate, nowMin: number, busy: Interval[]): number[] {
  const hours = bookingHours();
  if (!hours || day < today || day > addDays(today, DAYS_AHEAD)) return [];
  const out: number[] = [];
  for (let s = hours.start; s + SLOT_MIN <= hours.end; s += SLOT_MIN) {
    if (day === today && s < nowMin + LEAD_MIN) continue;
    const e = s + SLOT_MIN;
    if (busy.some((b) => b.start < e && b.end > s)) continue;
    out.push(s);
  }
  return out;
}

export function nowInApp(): { today: ISODate; nowMin: number } {
  const z = zoned(new Date(), ownerCtx().timeZone);
  return { today: z.iso, nowMin: z.minutes };
}

// ── Client IP ─────────────────────────────────────────────────────

export interface Client { ip: string; ipHash: string; userAgent: string }

export async function currentClient(): Promise<Client> {
  const h = await headers();
  // Vercel sets x-forwarded-for; the first entry is the client.
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
  const salt = process.env.SESSION_SECRET ?? "";
  const ipHash = createHash("sha256").update(`${salt}|book|${ip}`).digest("hex").slice(0, 32);
  return { ip, ipHash, userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

// ── Captcha ───────────────────────────────────────────────────────

export type CaptchaConfig =
  | { kind: "turnstile"; siteKey: string }
  | { kind: "builtin"; question: string; token: string };

export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim()
    ? process.env.TURNSTILE_SITE_KEY.trim()
    : null;
}

const CHALLENGE_TTL_MS = 10 * 60_000;
/** Humans take a few seconds to fill the form; scripts usually don't wait. */
const MIN_FILL_MS = 3_000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(`captcha|${data}`).digest("base64url");
}

/** A fresh captcha for the booking form. */
export function newCaptcha(): CaptchaConfig {
  const siteKey = turnstileSiteKey();
  if (siteKey) return { kind: "turnstile", siteKey };
  const a = randomInt(11, 50);
  const b = randomInt(2, 10);
  const op = randomInt(0, 2) === 0 ? "+" : "×";
  const answer = op === "+" ? a + b : a * b;
  const issued = Date.now();
  const nonce = randomBytes(12).toString("base64url");
  const payload = `${issued}.${nonce}`;
  return { kind: "builtin", question: `${a} ${op} ${b}`, token: `${payload}.${sign(`${payload}|${answer}`)}` };
}

export type CaptchaResult = { ok: true; ref: string } | { ok: false; reason: string };

async function verifyTurnstile(response: string, ip: string): Promise<CaptchaResult> {
  if (!response) return { ok: false, reason: "Please complete the captcha." };
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response });
    if (ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    if (!data.success) return { ok: false, reason: "Captcha check failed. Please try again." };
    // Turnstile tokens are single-use on Cloudflare's side; hash it as our replay key.
    return { ok: true, ref: `ts:${createHash("sha256").update(response).digest("hex").slice(0, 40)}` };
  } catch {
    return { ok: false, reason: "Couldn't reach the captcha service. Please try again." };
  }
}

function verifyBuiltin(token: string, answer: string): CaptchaResult {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "Captcha expired. Please try again." };
  const [issuedRaw, nonce, mac] = parts;
  const issued = Number(issuedRaw);
  const age = Date.now() - issued;
  if (!Number.isFinite(issued) || age > CHALLENGE_TTL_MS || age < 0) return { ok: false, reason: "Captcha expired. Please try again." };
  if (age < MIN_FILL_MS) return { ok: false, reason: "That was quick. Please check the form and try again." };
  const n = answer.trim();
  if (!/^\d{1,4}$/.test(n)) return { ok: false, reason: "Wrong captcha answer." };
  const expected = Buffer.from(sign(`${issuedRaw}.${nonce}|${Number(n)}`));
  const got = Buffer.from(mac);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return { ok: false, reason: "Wrong captcha answer." };
  return { ok: true, ref: `b:${nonce}` };
}

export async function verifyCaptcha(form: FormData, client: Client): Promise<CaptchaResult> {
  if (turnstileSiteKey()) return verifyTurnstile(String(form.get("cf-turnstile-response") ?? ""), client.ip);
  return verifyBuiltin(String(form.get("captcha_token") ?? ""), String(form.get("captcha_answer") ?? ""));
}

// ── Captcha-failure lockout (reuses the login_attempts table) ─────

interface AttemptRow { key: string; failures: number; window_start: string; locked_until: string | null }

/** Seconds this client is locked out of booking, or 0. */
export async function bookingLockedFor(client: Client): Promise<number> {
  try {
    const { data } = await db().from("login_attempts").select("locked_until").eq("key", `book:${client.ipHash}`).maybeSingle();
    const until = data?.locked_until ? Date.parse(data.locked_until) : 0;
    return until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
  } catch {
    return 0;
  }
}

export async function recordCaptchaFailure(client: Client): Promise<void> {
  const key = `book:${client.ipHash}`;
  try {
    const { data } = await db().from("login_attempts").select("key,failures,window_start,locked_until").eq("key", key).maybeSingle();
    const now = Date.now();
    const row: AttemptRow = (data as AttemptRow | null) ?? { key, failures: 0, window_start: new Date(now).toISOString(), locked_until: null };
    // Failures older than a day don't count.
    if (now - Date.parse(row.window_start) > 24 * 60 * 60_000) {
      row.failures = 0;
      row.window_start = new Date(now).toISOString();
    }
    row.failures += 1;
    if (row.failures >= LIMITS.captchaFailures) {
      row.locked_until = new Date(now + LIMITS.captchaLockMin * 60_000).toISOString();
      row.failures = 0;
      row.window_start = new Date(now).toISOString();
    }
    await db().from("login_attempts").upsert(row, { onConflict: "key" });
  } catch {}
}

/** "10:30" for a minute count — used in storage-independent messages. */
export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
