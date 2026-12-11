import { cache } from "react";
/**
 * Date helpers. Calendar dates are plain "YYYY-MM-DD" strings and times are
 * minutes since midnight, both in the app timezone (APP_TIMEZONE). Calendar
 * arithmetic happens in UTC, so the server's own timezone never matters.
 */

export type ISODate = string;

export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

// Set by lib/tenant.ts on the server: the signed-in user's own time zone.
let timeZoneResolver: (() => string | null) | null = null;
export function setTimeZoneResolver(fn: () => string | null): void {
  timeZoneResolver = fn;
}

/** The current user's time zone on the server (lib/tenant.ts), else APP_TIMEZONE. */
export function appTimeZone(): string {
  try {
    const tz = timeZoneResolver?.();
    if (tz) return tz;
  } catch {}
  return process.env.APP_TIMEZONE?.trim() || "Asia/Kolkata";
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Wall-clock date and time of an instant in `tz`. */
export function zoned(date: Date, tz: string): { iso: ISODate; minutes: number; seconds: number } {
  const p: Record<string, string> = {};
  for (const part of partsFormatter(tz).formatToParts(date)) p[part.type] = part.value;
  return {
    iso: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    seconds: Number(p.second),
  };
}

/** The instant at which `iso` begins in `tz`. */
export function zonedMidnight(iso: ISODate, tz: string): Date {
  const guess = parseISO(iso).getTime();
  const z = zoned(new Date(guess), tz);
  const wall = parseISO(z.iso).getTime() + z.minutes * 60_000 + z.seconds * 1000;
  return new Date(guess - (wall - guess));
}

export function parseISO(iso: ISODate): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

export function addMonths(iso: ISODate, n: number): ISODate {
  const d = parseISO(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toISO(d);
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(iso: ISODate): number {
  return (parseISO(iso).getUTCDay() + 6) % 7;
}

export function startOfWeek(iso: ISODate): ISODate {
  return addDays(iso, -weekdayIndex(iso));
}

export function startOfMonth(iso: ISODate): ISODate {
  return `${iso.slice(0, 8)}01`;
}

export function endOfMonth(iso: ISODate): ISODate {
  return addDays(addMonths(startOfMonth(iso), 1), -1);
}

/** Whole days from `a` to `b` (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);
}

export function dayOfMonth(iso: ISODate): number {
  return Number(iso.slice(8, 10));
}

/*
 * Display format (Settings → Date and time). Stored per device in the
 * "datefmt" and "clock" cookies.
 *  - Server components: each page calls `await initFormat()` (lib/format.ts)
 *    first; the formatters below then pick it up for that request.
 *  - Client components: read it with useFormat() and pass it explicitly,
 *    so server and browser render the same text.
 */
export type DateOrder = "dmy" | "mdy";
export type Clock = "24" | "12";
export interface Fmt {
  order: DateOrder;
  clock: Clock;
}
export const DEFAULT_FMT: Fmt = { order: "dmy", clock: "24" };

export function parseFmt(order?: string | null, clock?: string | null): Fmt {
  return { order: order === "mdy" ? "mdy" : "dmy", clock: clock === "12" ? "12" : "24" };
}

// Per-request holder on the server (React cache is scoped to one render).
const requestFmt = cache((): { fmt: Fmt } => ({ fmt: DEFAULT_FMT }));

export function setRequestFmt(fmt: Fmt): void {
  try {
    requestFmt().fmt = fmt;
  } catch {}
}

export function activeFmt(): Fmt {
  if (typeof document !== "undefined") {
    const ds = document.documentElement.dataset;
    return parseFmt(ds.datefmt, ds.clock);
  }
  try {
    return requestFmt().fmt;
  } catch {
    return DEFAULT_FMT;
  }
}

/** "4 Dec" or "Dec 4" */
function dm(d: Date, f: Fmt): string {
  return f.order === "mdy" ? `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}` : `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
}

/** "Fri, 4 Dec 2026" / "Fri, Dec 4, 2026" */
export function formatLongDate(iso: ISODate, f: Fmt = activeFmt()): string {
  const d = parseISO(iso);
  return `${WEEKDAYS_SHORT[weekdayIndex(iso)]}, ${dm(d, f)}${f.order === "mdy" ? "," : ""} ${d.getUTCFullYear()}`;
}

/** "Fri 4 Dec" / "Fri Dec 4" */
export function formatShortDate(iso: ISODate, f: Fmt = activeFmt()): string {
  return `${WEEKDAYS_SHORT[weekdayIndex(iso)]} ${dm(parseISO(iso), f)}`;
}

/** "4 Dec" / "Dec 4" */
export function formatDayMonth(iso: ISODate, f: Fmt = activeFmt()): string {
  return dm(parseISO(iso), f);
}

/** Minutes since midnight for display: "18:30" or "6:30 pm". */
export function formatClock(min: number, f: Fmt = activeFmt()): string {
  if (f.clock === "24") return formatMinutes(min);
  const m = Math.max(0, Math.min(1440, Math.round(min))) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "HH:MM[:SS]" from the database → display time. */
export function formatTimeOfDay(t: string, f: Fmt = activeFmt()): string {
  const [h, m] = t.split(":").map(Number);
  return formatClock(h * 60 + m, f);
}

export function formatMonthYear(iso: ISODate): string {
  const d = parseISO(iso);
  return `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Minutes since midnight → "HH:MM". */
export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.min(1440, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "HH:MM" or "HH:MM:SS" → minutes since midnight. */
export function parseTime(t: string | null | undefined): number | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/** "1h 20m" / "35m" */
export function formatDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}
