// Copied from ../../../../lib/quickadd.ts (pure code, no server imports). Keep both in step; see offline-sync report.
/**
 * Parses quick-add text such as "Gym tomorrow 7am #health !high every week".
 *
 * Supported tokens:
 *   #tag                       tags
 *   !high / !med / !low (!h/!m/!l, !1/!2/!3)   priority
 *   today, tonight, tomorrow (tmr, tmrw)
 *   mon…sun / monday…sunday (next occurrence; "next fri" too)
 *   "in 3 days", "next week"
 *   12 dec, dec 12, 12/1 (day/month, or month/day if set in Settings), 2026-12-12
 *   7am, 7:30pm, 19:00, noon, "at 7"
 *   daily, weekly, monthly, yearly, weekdays, "every other day", "every 2 weeks",
 *   "every mon and wed", "every month" … plus "5 times" / "x5" to stop after N
 */
import { addDays, weekdayIndex, type ISODate } from "./dates";
import { normalizeRule, serializeRule, type Freq, type Rule } from "./recurrence";

export type Priority = "low" | "med" | "high";
/** A repeat rule string, see lib/recurrence.ts. */
export type Recurrence = string;

export interface ParsedTask {
  title: string;
  due_date: ISODate | null;
  due_time: string | null; // "HH:MM"
  tags: string[];
  priority: Priority;
  recurrence: Recurrence | null;
}

const DAY_NAMES: Record<string, number> = {
  mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, wednesday: 2,
  thu: 3, thur: 3, thurs: 3, thursday: 3, fri: 4, friday: 4,
  sat: 5, saturday: 5, sun: 6, sunday: 6,
};

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const PRIORITY: Record<string, Priority> = {
  high: "high", h: "high", "1": "high", hi: "high",
  med: "med", medium: "med", m: "med", "2": "med",
  low: "low", l: "low", "3": "low", lo: "low",
};

const pad = (n: number) => String(n).padStart(2, "0");

function nextWeekday(today: ISODate, target: number, forceNext: boolean): ISODate {
  let delta = (target - weekdayIndex(today) + 7) % 7;
  if (delta === 0 && forceNext) delta = 7;
  if (delta === 0) delta = 7; // "fri" said on a Friday means next Friday
  return addDays(today, delta);
}

function dateFromDayMonth(today: ISODate, day: number, month: number): ISODate | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = Number(today.slice(0, 4));
  let iso = `${year}-${pad(month)}-${pad(day)}`;
  if (iso < today) iso = `${++year}-${pad(month)}-${pad(day)}`;
  // Reject impossible dates like 31 Feb.
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 ? iso : null;
}

function parseClock(h: number, m: number, meridiem: string | undefined): string | null {
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    if (meridiem === "pm" && h !== 12) h += 12;
    if (meridiem === "am" && h === 12) h = 0;
  }
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

/** `order` decides how numeric dates like 12/1 are read: day/month (default) or month/day. */
export function parseQuickAdd(input: string, today: ISODate, order: "dmy" | "mdy" = "dmy"): ParsedTask {
  const result: ParsedTask = { title: "", due_date: null, due_time: null, tags: [], priority: "med", recurrence: null };
  let text = ` ${input.trim().replace(/\s+/g, " ")} `;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = text.match(re);
    if (m && fn(m) !== false) text = text.replace(m[0], " ");
  };

  // Tags and priority
  text = text.replace(/\s#([\p{L}\p{N}_-]+)/gu, (_, tag: string) => {
    result.tags.push(tag.toLowerCase());
    return " ";
  });
  take(/\s!(high|hi|h|1|medium|med|m|2|low|lo|l|3)(?=\s)/i, (m) => {
    result.priority = PRIORITY[m[1].toLowerCase()];
  });

  // Recurrence (Google-style): every day / other day / 3 weeks / weekday / mon and wed / month / year
  const rec: { rule: Rule | null } = { rule: null };
  const UNITS: Record<string, Freq> = { day: "DAILY", days: "DAILY", week: "WEEKLY", weeks: "WEEKLY", month: "MONTHLY", months: "MONTHLY", year: "YEARLY", years: "YEARLY" };
  take(/\s(?:every\s+weekday|weekdays)(?=\s)/i, () => { rec.rule = { freq: "WEEKLY", interval: 1, byDay: [0, 1, 2, 3, 4] }; });
  if (!rec.rule) take(/\s(?:every\s+weekend|weekends)(?=\s)/i, () => { rec.rule = { freq: "WEEKLY", interval: 1, byDay: [5, 6] }; });
  if (!rec.rule) {
    take(/\severy\s+(other|\d{1,3})\s+(days?|weeks?|months?|years?)(?=\s)/i, (m) => {
      const n = m[1].toLowerCase() === "other" ? 2 : Number(m[1]);
      if (n < 1) return false;
      rec.rule = { freq: UNITS[m[2].toLowerCase()], interval: n };
    });
  }
  if (!rec.rule) take(/\s(?:every\s+day|daily)(?=\s)/i, () => { rec.rule = { freq: "DAILY", interval: 1 }; });
  if (!rec.rule) take(/\s(?:every\s+month|monthly)(?=\s)/i, () => { rec.rule = { freq: "MONTHLY", interval: 1 }; });
  if (!rec.rule) take(/\s(?:every\s+week|weekly)(?=\s)/i, () => { rec.rule = { freq: "WEEKLY", interval: 1 }; });
  if (!rec.rule) take(/\s(?:every\s+year|yearly|annually)(?=\s)/i, () => { rec.rule = { freq: "YEARLY", interval: 1 }; });
  if (!rec.rule) {
    take(/\severy\s+([a-z]+(?:\s*(?:,|and|&)\s*[a-z]+)*)(?=\s)/i, (m) => {
      const days = m[1].toLowerCase().split(/\s*(?:,|and|&)\s*/).map((d) => DAY_NAMES[d]);
      if (!days.length || days.some((d) => d === undefined)) return false;
      rec.rule = { freq: "WEEKLY", interval: 1, byDay: [...new Set(days)].sort() };
    });
  }
  // "5 times" / "for 5 times" / "x5" stop the series after N
  if (rec.rule) {
    take(/\s(?:for\s+)?(\d{1,3})\s+times(?=\s)|\sx(\d{1,3})(?=\s)/i, (m) => {
      const n = Number(m[1] ?? m[2]);
      if (n < 1) return false;
      rec.rule!.count = n;
    });
  }

  // Time
  take(/\s(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?(?=\s)/i, (m) => {
    const t = parseClock(Number(m[1]), Number(m[2]), m[3]?.toLowerCase());
    if (!t) return false;
    result.due_time = t;
  });
  if (!result.due_time) {
    take(/\s(?:at\s+)?(\d{1,2})\s*(am|pm)(?=\s)/i, (m) => {
      const t = parseClock(Number(m[1]), 0, m[2].toLowerCase());
      if (!t) return false;
      result.due_time = t;
    });
  }
  if (!result.due_time) take(/\s(?:at\s+)?noon(?=\s)/i, () => { result.due_time = "12:00"; });
  if (!result.due_time) {
    take(/\sat\s+(\d{1,2})(?=\s)/i, (m) => {
      const t = parseClock(Number(m[1]), 0, undefined);
      if (!t) return false;
      result.due_time = t;
    });
  }

  // Date
  if (!result.due_date) {
    take(/\s(today|tonight)(?=\s)/i, (m) => {
      result.due_date = today;
      if (m[1].toLowerCase() === "tonight" && !result.due_time) result.due_time = "20:00";
    });
  }
  if (!result.due_date) take(/\s(tomorrow|tmrw|tmr)(?=\s)/i, () => { result.due_date = addDays(today, 1); });
  if (!result.due_date) take(/\sin\s+(\d{1,3})\s+days?(?=\s)/i, (m) => { result.due_date = addDays(today, Number(m[1])); });
  if (!result.due_date) take(/\snext\s+week(?=\s)/i, () => { result.due_date = nextWeekday(today, 0, true); });
  if (!result.due_date) {
    take(/\s(?:(next|on)\s+)?(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?=\s)/i, (m) => {
      const wd = DAY_NAMES[m[2].toLowerCase()];
      if (wd === undefined) return false;
      result.due_date = nextWeekday(today, wd, m[1]?.toLowerCase() === "next");
    });
  }
  if (!result.due_date) {
    take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => {
      result.due_date = `${m[1]}-${m[2]}-${m[3]}`;
    });
  }
  if (!result.due_date) {
    take(/\s(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})(?=\s)/i, (m) => {
      const month = MONTHS[m[2].toLowerCase()];
      if (!month) return false;
      const iso = dateFromDayMonth(today, Number(m[1]), month);
      if (!iso) return false;
      result.due_date = iso;
    });
  }
  if (!result.due_date) {
    take(/\s(?:on\s+)?([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?=\s)/i, (m) => {
      const month = MONTHS[m[1].toLowerCase()];
      if (!month) return false;
      const iso = dateFromDayMonth(today, Number(m[2]), month);
      if (!iso) return false;
      result.due_date = iso;
    });
  }
  if (!result.due_date) {
    take(/\s(\d{1,2})\/(\d{1,2})(?=\s)/, (m) => {
      const [a, b] = [Number(m[1]), Number(m[2])];
      const iso = order === "mdy" ? dateFromDayMonth(today, b, a) : dateFromDayMonth(today, a, b);
      if (!iso) return false;
      result.due_date = iso;
    });
  }

  if (rec.rule) {
    const r = rec.rule;
    if (!result.due_date) {
      // "every mon and wed" starts on the next matching day (today counts).
      result.due_date = today;
      if (r.freq === "WEEKLY" && r.byDay?.length) {
        while (!r.byDay.includes(weekdayIndex(result.due_date))) result.due_date = addDays(result.due_date, 1);
      }
    }
    result.recurrence = serializeRule(normalizeRule(r, result.due_date));
  }
  if (result.due_time && !result.due_date) result.due_date = today;

  result.title = text.replace(/\s+/g, " ").trim();
  return result;
}
