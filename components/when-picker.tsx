"use client";

import { useState } from "react";
import { useFormat } from "./format-context";
import { addDays, addMonths, DEFAULT_FMT, formatMonthYear, formatTimeOfDay, type Fmt, startOfMonth, startOfWeek, weekdayIndex, WEEKDAYS_SHORT, zoned, type ISODate } from "@/lib/dates";
import { IconChevronLeft, IconChevronRight, IconClock, IconRepeat } from "./icons";
import { RepeatPicker } from "./repeat-picker";

export interface When {
  date: ISODate | null;
  time: string | null; // "HH:MM"
  rule: string | null;
}

/** Today in the app timezone (set on <html data-tz>), on the client. */
export function clientToday(): ISODate {
  const tz = typeof document !== "undefined" ? document.documentElement.dataset.tz : undefined;
  try {
    return zoned(new Date(), tz || Intl.DateTimeFormat().resolvedOptions().timeZone).iso;
  } catch {
    return zoned(new Date(), "UTC").iso;
  }
}

/** "Today", "Tomorrow", "Fri", "Mon 14 Dec", "14 Dec 2027" */
export function friendlyDate(iso: ISODate, today: ISODate, f: Fmt = DEFAULT_FMT): string {
  const diff = Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = WEEKDAYS_SHORT[weekdayIndex(iso)];
  const mon = d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  const dm = f.order === "mdy" ? `${mon} ${d.getUTCDate()}` : `${d.getUTCDate()} ${mon}`;
  if (diff > 1 && diff < 7) return wd;
  return iso.slice(0, 4) === today.slice(0, 4) ? `${wd} ${dm}` : `${dm} ${iso.slice(0, 4)}`;
}

/** "18:30" → "6:30 pm" (12-hour) or "18:30" (24-hour) */
export function friendlyTime(t: string, f: Fmt = DEFAULT_FMT): string {
  return formatTimeOfDay(t, f);
}

const TIMES = ["09:00", "12:00", "15:00", "18:00", "21:00"];

const chip = (on: boolean) =>
  `inline-flex h-8 items-center rounded-full px-3 text-xs font-medium ${on ? "bg-accent text-accent-ink" : "bg-raised text-muted hover:text-ink"}`;

/**
 * Date shortcuts, a month calendar, time and repeat. Used by quick add and
 * the calendar's "add task here" sheet.
 */
export function WhenPicker({ value, onChange, today }: { value: When; onChange: (v: When) => void; today: ISODate }) {
  const fmt = useFormat();
  const [month, setMonth] = useState(startOfMonth(value.date ?? today));
  const set = (patch: Partial<When>) => {
    const next = { ...value, ...patch };
    // A time or repeat needs a day; default to today like Google does.
    if ((next.time || next.rule) && !next.date) next.date = today;
    if (!next.date) { next.time = null; next.rule = null; }
    onChange(next);
    if (patch.date) setMonth(startOfMonth(patch.date));
  };

  const saturday = addDays(today, (5 - weekdayIndex(today) + 7) % 7 || 7);
  const nextMonday = addDays(startOfWeek(today), 7);
  const shortcuts: [string, ISODate | null][] = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["This weekend", saturday],
    ["Next week", nextMonday],
    ["No date", null],
  ];

  const gridStart = startOfWeek(month);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const rows = days[35].slice(0, 7) === month.slice(0, 7) ? 6 : 5;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {shortcuts.map(([label, d]) => (
          <button key={label} type="button" onClick={() => set({ date: d })} className={chip(d !== null && value.date === d)}>
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold">{formatMonthYear(month)}</span>
          <div className="flex">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink">
              <IconChevronLeft size={16} />
            </button>
            <button type="button" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink">
              <IconChevronRight size={16} />
            </button>
          </div>
        </div>
        <div role="grid" aria-label={formatMonthYear(month)} className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAYS_SHORT.map((d) => (
            <span key={d} className="py-1 text-[11px] font-medium text-dim">{d.slice(0, 2)}</span>
          ))}
          {days.slice(0, rows * 7).map((d) => {
            const selected = d === value.date;
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const isToday = d === today;
            return (
              <button
                key={d}
                type="button"
                role="gridcell"
                aria-selected={selected}
                aria-label={d}
                onClick={() => set({ date: d })}
                className={`mx-auto flex size-9 items-center justify-center rounded-full text-[13px] tabular-nums ${
                  selected
                    ? "bg-accent font-semibold text-accent-ink"
                    : isToday
                      ? "font-semibold text-accent ring-1 ring-accent/50 hover:bg-raised"
                      : inMonth
                        ? d < today ? "text-dim hover:bg-raised" : "text-ink hover:bg-raised"
                        : "text-ghost hover:bg-raised"
                }`}
              >
                {Number(d.slice(8, 10))}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-rule pt-3">
        <label className="flex items-center gap-2 text-[13px] text-muted" htmlFor="when-time">
          <IconClock size={14} /> Time
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            id="when-time"
            type="time"
            value={value.time ?? ""}
            onChange={(e) => set({ time: e.target.value || null })}
            className="h-8 rounded-lg border border-edge-2 bg-card px-2 text-[13px] text-ink outline-none focus:border-accent"
          />
          {TIMES.map((t) => (
            <button key={t} type="button" onClick={() => set({ time: t })} className={chip(value.time === t)}>
              {friendlyTime(t, fmt)}
            </button>
          ))}
          {value.time && (
            <button type="button" onClick={() => set({ time: null })} className="h-8 px-2 text-xs text-dim hover:text-ink">
              No time
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-rule pt-3">
        <label className="flex items-center gap-2 text-[13px] text-muted" htmlFor="when-repeat">
          <IconRepeat size={14} /> Repeat
        </label>
        <RepeatPicker id="when-repeat" value={value.rule} anchor={value.date ?? today} onChange={(rule) => set({ rule })} />
      </div>
    </div>
  );
}
