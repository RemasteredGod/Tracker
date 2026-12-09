// Copied from ../../../../lib/recurrence.ts (pure code, no server imports). Keep both in step; see offline-sync report.
/**
 * Repeat rules for tasks, modelled on Google Calendar's options.
 *
 * Stored in tasks.recurrence as a small RRULE subset, e.g.
 *   FREQ=DAILY;INTERVAL=2
 *   FREQ=WEEKLY;BYDAY=MO,WE,FR
 *   FREQ=MONTHLY;BYMONTHDAY=15
 *   FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1        (last Friday)
 *   FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=4;COUNT=5
 *   …;UNTIL=2027-03-31
 * The legacy values "daily", "weekly" and "monthly" are still understood.
 *
 * A recurring task is one row. Completing it creates the next instance
 * (see setTaskDone); COUNT is decremented on each new instance.
 */
import { addDays, addMonths, diffDays, formatDayMonth, MONTHS_SHORT, parseISO, startOfWeek, toISO, weekdayIndex, WEEKDAYS_SHORT, type Fmt, type ISODate } from "./dates";

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export interface Rule {
  freq: Freq;
  interval: number;
  /** Weekdays, 0 = Monday … 6 = Sunday. WEEKLY: days of the week. MONTHLY with setPos: the weekday. */
  byDay?: number[];
  /** MONTHLY: 1…4 or -1 (last) together with a single byDay. */
  setPos?: number;
  /** MONTHLY / YEARLY: day of the month. */
  monthDay?: number;
  /** YEARLY: 1…12. */
  month?: number;
  until?: ISODate;
  /** Occurrences left, including the current one. */
  count?: number;
}

const DAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const ORDINALS: Record<number, string> = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" };
const FREQS: Freq[] = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const UNIT: Record<Freq, [string, string]> = { DAILY: ["day", "days"], WEEKLY: ["week", "weeks"], MONTHLY: ["month", "months"], YEARLY: ["year", "years"] };

const clampInt = (v: unknown, lo: number, hi: number): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : undefined;
};

export function parseRule(raw: string | null | undefined): Rule | null {
  if (!raw) return null;
  const s = raw.trim();
  if (s === "daily") return { freq: "DAILY", interval: 1 };
  if (s === "weekly") return { freq: "WEEKLY", interval: 1 };
  if (s === "monthly") return { freq: "MONTHLY", interval: 1 };
  if (s.length > 200) return null;

  const parts = new Map<string, string>();
  for (const p of s.split(";")) {
    const i = p.indexOf("=");
    if (i > 0) parts.set(p.slice(0, i).toUpperCase(), p.slice(i + 1).toUpperCase());
  }
  const freq = parts.get("FREQ") as Freq;
  if (!FREQS.includes(freq)) return null;
  const rule: Rule = { freq, interval: clampInt(parts.get("INTERVAL") ?? 1, 1, 999) ?? 1 };

  const days = (parts.get("BYDAY") ?? "").split(",").map((d) => DAY_CODES.indexOf(d)).filter((d) => d >= 0);
  if (days.length) rule.byDay = [...new Set(days)].sort();
  const setPos = clampInt(parts.get("BYSETPOS"), -1, 4);
  if (setPos && rule.byDay?.length === 1 && freq === "MONTHLY") rule.setPos = setPos;
  rule.monthDay = clampInt(parts.get("BYMONTHDAY"), 1, 31);
  rule.month = clampInt(parts.get("BYMONTH"), 1, 12);
  const until = parts.get("UNTIL");
  if (until && /^\d{4}-\d{2}-\d{2}$/.test(until)) rule.until = until;
  rule.count = clampInt(parts.get("COUNT"), 1, 999);
  if (freq === "MONTHLY" && rule.byDay && !rule.setPos) delete rule.byDay;
  return rule;
}

export function serializeRule(r: Rule): string {
  const out = [`FREQ=${r.freq}`];
  if (r.interval > 1) out.push(`INTERVAL=${r.interval}`);
  if (r.byDay?.length) out.push(`BYDAY=${r.byDay.map((d) => DAY_CODES[d]).join(",")}`);
  if (r.setPos) out.push(`BYSETPOS=${r.setPos}`);
  if (r.month) out.push(`BYMONTH=${r.month}`);
  if (r.monthDay) out.push(`BYMONTHDAY=${r.monthDay}`);
  if (r.until) out.push(`UNTIL=${r.until}`);
  if (r.count) out.push(`COUNT=${r.count}`);
  return out.join(";");
}

/** Validates any client-supplied value. Returns the canonical string or null. */
export function sanitizeRule(raw: unknown, anchor: ISODate): string | null {
  if (typeof raw !== "string") return null;
  const r = parseRule(raw);
  return r ? serializeRule(normalizeRule(r, anchor)) : null;
}

/** Which week of the month `iso` falls in (1…5) and whether it is the last such weekday. */
export function nthWeekday(iso: ISODate): { nth: number; last: boolean } {
  const d = Number(iso.slice(8, 10));
  return { nth: Math.ceil(d / 7), last: addDays(iso, 7).slice(5, 7) !== iso.slice(5, 7) };
}

/** Fills in the fields implied by the first date so the rule doesn't drift. */
export function normalizeRule(r: Rule, anchor: ISODate): Rule {
  const out: Rule = { ...r };
  if (out.freq === "WEEKLY" && !out.byDay?.length) out.byDay = [weekdayIndex(anchor)];
  if (out.freq === "MONTHLY" && !out.setPos && !out.monthDay) out.monthDay = Number(anchor.slice(8, 10));
  if (out.freq === "YEARLY") {
    out.month ??= Number(anchor.slice(5, 7));
    out.monthDay ??= Number(anchor.slice(8, 10));
    delete out.byDay;
  }
  if (out.freq === "DAILY") delete out.byDay;
  if (out.freq !== "MONTHLY") delete out.setPos;
  if (out.freq !== "MONTHLY" && out.freq !== "YEARLY") delete out.monthDay;
  if (out.freq !== "YEARLY") delete out.month;
  return out;
}

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateIn(year: number, month: number, day: number): ISODate {
  return toISO(new Date(Date.UTC(year, month - 1, Math.min(day, lastDay(year, month)))));
}

/** The `pos`-th `weekday` (0 = Mon) of a month; pos -1 = last. */
function nthWeekdayOf(year: number, month: number, weekday: number, pos: number): ISODate {
  if (pos > 0) {
    const first = dateIn(year, month, 1);
    return addDays(first, ((weekday - weekdayIndex(first) + 7) % 7) + (pos - 1) * 7);
  }
  const last = dateIn(year, month, 31);
  return addDays(last, -((weekdayIndex(last) - weekday + 7) % 7));
}

/**
 * First occurrence strictly after `after`. `anchor` is the current instance's
 * date and fixes the phase for intervals ("every 2 weeks"). Null when the
 * rule has ended (UNTIL passed).
 */
export function nextOccurrence(rule: Rule, after: ISODate, anchor: ISODate): ISODate | null {
  const r = normalizeRule(rule, anchor);
  const n = r.interval;
  let next: ISODate | null = null;

  if (r.freq === "DAILY") {
    const steps = Math.max(0, Math.floor(diffDays(anchor, after) / n)) + 1;
    next = addDays(anchor, steps * n);
  } else if (r.freq === "WEEKLY") {
    const week0 = startOfWeek(anchor);
    for (let i = 1; i <= 7 * n + 7 && !next; i++) {
      const d = addDays(after, i);
      const weeks = Math.round(diffDays(week0, startOfWeek(d)) / 7);
      if (weeks % n === 0 && r.byDay!.includes(weekdayIndex(d))) next = d;
    }
  } else {
    const months = r.freq === "MONTHLY" ? n : 12 * n;
    for (let k = 0; k < 400 && !next; k++) {
      const m = parseISO(addMonths(`${anchor.slice(0, 8)}01`, k * months));
      const y = m.getUTCFullYear();
      const mo = r.freq === "YEARLY" ? r.month! : m.getUTCMonth() + 1;
      const d = r.setPos ? nthWeekdayOf(y, mo, r.byDay![0], r.setPos) : dateIn(y, mo, r.monthDay!);
      if (d > after) next = d;
    }
  }
  if (next && r.until && next > r.until) return null;
  return next;
}

/** The rule to store on the next instance (COUNT counts down), or null when the series ends. */
export function advanceRule(raw: string, anchor: ISODate): string | null {
  const r = parseRule(raw);
  if (!r) return null;
  if (r.count !== undefined) {
    if (r.count <= 1) return null;
    return serializeRule({ ...normalizeRule(r, anchor), count: r.count - 1 });
  }
  return serializeRule(normalizeRule(r, anchor));
}

const isWeekdays = (d?: number[]) => d?.length === 5 && d.every((x, i) => x === i);

/** "Weekly on Mon, Wed", "Monthly on the last Fri", "Every 2 days, 5 times" */
export function describeRule(raw: string | Rule | null | undefined, anchor?: ISODate | null, f?: Fmt): string {
  const r0 = typeof raw === "string" || !raw ? parseRule(raw) : raw;
  if (!r0) return "Does not repeat";
  const r = anchor ? normalizeRule(r0, anchor) : r0;
  const every = r.interval > 1 ? `Every ${r.interval} ${UNIT[r.freq][1]}` : null;
  let text: string;
  switch (r.freq) {
    case "DAILY":
      text = every ?? "Daily";
      break;
    case "WEEKLY":
      if (isWeekdays(r.byDay) && !every) text = "Every weekday (Mon–Fri)";
      else text = `${every ?? "Weekly"}${r.byDay?.length ? ` on ${r.byDay.map((d) => WEEKDAYS_SHORT[d]).join(", ")}` : ""}`;
      break;
    case "MONTHLY":
      text = `${every ?? "Monthly"}${r.setPos ? ` on the ${ORDINALS[r.setPos]} ${WEEKDAYS_SHORT[r.byDay![0]]}` : r.monthDay ? ` on day ${r.monthDay}` : ""}`;
      break;
    case "YEARLY":
      text = `${every ?? "Annually"}${r.month && r.monthDay ? ` on ${r.monthDay} ${MONTHS_SHORT[r.month - 1]}` : ""}`;
      break;
  }
  if (r.until) text += `, until ${formatDayMonth(r.until, f)}${r.until.slice(0, 4) !== (anchor ?? "").slice(0, 4) ? ` ${r.until.slice(0, 4)}` : ""}`;
  if (r.count) text += r.count === 1 ? ", last time" : `, ${r.count} times`;
  return text;
}

/** The Google-style menu for a given first date. */
export function rulePresets(anchor: ISODate, f?: Fmt): { value: string; label: string }[] {
  const wd = weekdayIndex(anchor);
  const { nth, last } = nthWeekday(anchor);
  const list: Rule[] = [
    { freq: "DAILY", interval: 1 },
    { freq: "WEEKLY", interval: 1, byDay: [wd] },
  ];
  if (nth <= 4) list.push({ freq: "MONTHLY", interval: 1, byDay: [wd], setPos: nth });
  if (last) list.push({ freq: "MONTHLY", interval: 1, byDay: [wd], setPos: -1 });
  list.push(
    { freq: "MONTHLY", interval: 1, monthDay: Number(anchor.slice(8, 10)) },
    { freq: "YEARLY", interval: 1 },
    { freq: "WEEKLY", interval: 1, byDay: [0, 1, 2, 3, 4] },
  );
  return list.map((r) => {
    const n = normalizeRule(r, anchor);
    return { value: serializeRule(n), label: describeRule(n, null, f) };
  });
}

/** Next few dates, for the custom editor's preview. */
export function upcomingDates(raw: string, anchor: ISODate, max = 4): ISODate[] {
  const r = parseRule(raw);
  if (!r) return [];
  const out = [anchor];
  let cur = anchor;
  const limit = r.count ?? Infinity;
  while (out.length < Math.min(max, limit)) {
    const n = nextOccurrence(r, cur, cur);
    if (!n) break;
    out.push(n);
    cur = n;
  }
  return out;
}


/**
 * Future dates of a series after its current instance (`anchor`), within
 * [from, to]. Used to draw upcoming repeats on the calendar. COUNT includes
 * the current instance, so at most count − 1 more are returned.
 */
export function occurrencesBetween(raw: string, anchor: ISODate, from: ISODate, to: ISODate, max = 400): ISODate[] {
  const r = parseRule(raw);
  if (!r) return [];
  const out: ISODate[] = [];
  let left = r.count !== undefined ? r.count - 1 : Infinity;
  let cur = anchor;
  for (let i = 0; i < max && left > 0; i++) {
    const n = nextOccurrence(r, cur, cur);
    if (!n || n > to) break;
    if (n >= from) out.push(n);
    left--;
    cur = n;
  }
  return out;
}

/** Next date of the series after `anchor`, skipping dates before `today`. Null when the series has ended. */
export function nextDueFrom(raw: string, anchor: ISODate, today: ISODate): ISODate | null {
  const rule = parseRule(raw);
  if (!rule) return null;
  let due = nextOccurrence(rule, anchor, anchor);
  for (let i = 0; due && due < today && i < 5000; i++) due = nextOccurrence(rule, due, due);
  return due;
}
