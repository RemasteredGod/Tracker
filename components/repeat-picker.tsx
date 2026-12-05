"use client";

import { useState } from "react";
import { useFormat } from "./format-context";
import { formatShortDate, WEEKDAYS_SHORT, type ISODate } from "@/lib/dates";
import { describeRule, normalizeRule, nthWeekday, parseRule, rulePresets, serializeRule, upcomingDates, type Freq, type Rule } from "@/lib/recurrence";

const CUSTOM = "__custom";
const ORD = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" } as Record<number, string>;
const UNITS: { freq: Freq; one: string; many: string }[] = [
  { freq: "DAILY", one: "day", many: "days" },
  { freq: "WEEKLY", one: "week", many: "weeks" },
  { freq: "MONTHLY", one: "month", many: "months" },
  { freq: "YEARLY", one: "year", many: "years" },
];

const small =
  "h-9 min-w-0 rounded-lg border border-edge-2 bg-card px-2.5 text-[13px] text-ink outline-none focus:border-accent";

/**
 * Google Calendar-style repeat menu: presets for the chosen date plus a
 * "Custom…" editor (every N units, weekdays, monthly mode, end condition).
 */
export function RepeatPicker({
  value, anchor, onChange, id,
}: { value: string | null; anchor: ISODate; onChange: (rule: string | null) => void; id?: string }) {
  const fmt = useFormat();
  const presets = rulePresets(anchor, fmt);
  const current = value ? serializeRule(normalizeRule(parseRule(value) ?? { freq: "DAILY", interval: 1 }, anchor)) : "";
  const isPreset = !current || presets.some((p) => p.value === current);
  const [customOpen, setCustom] = useState(false);
  const custom = customOpen || !isPreset;

  return (
    <div className="flex flex-col gap-2">
      <select
        id={id}
        aria-label="Repeat"
        value={custom ? CUSTOM : current}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setCustom(true);
            if (!current) onChange(serializeRule(normalizeRule({ freq: "WEEKLY", interval: 1 }, anchor)));
            return;
          }
          setCustom(false);
          onChange(e.target.value || null);
        }}
        className={`${small} w-full`}
      >
        <option value="">Does not repeat</option>
        {presets.map((p) => (
          <option key={p.value} value={p.value}>{p.label}</option>
        ))}
        <option value={CUSTOM}>{custom && current ? `Custom: ${describeRule(current, anchor, fmt)}` : "Custom…"}</option>
      </select>
      {custom && current && <CustomRepeat value={current} anchor={anchor} onChange={onChange} />}
    </div>
  );
}

function CustomRepeat({ value, anchor, onChange }: { value: string; anchor: ISODate; onChange: (rule: string) => void }) {
  const rule = normalizeRule(parseRule(value)!, anchor);
  const set = (patch: Partial<Rule>, drop: (keyof Rule)[] = []) => {
    const next: Rule = { ...rule, ...patch };
    for (const k of drop) delete next[k];
    onChange(serializeRule(normalizeRule(next, anchor)));
  };
  const ends = rule.until ? "until" : rule.count ? "count" : "never";
  const wd = new Date(`${anchor}T00:00:00Z`).getUTCDay();
  const anchorWd = (wd + 6) % 7;
  const { nth, last } = nthWeekday(anchor);
  const preview = upcomingDates(value, anchor, 4);
  const fmt = useFormat();

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-edge bg-bg/40 p-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">Every</span>
        <input
          type="number"
          min={1}
          max={99}
          value={rule.interval}
          onChange={(e) => set({ interval: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })}
          aria-label="Interval"
          className={`${small} w-16`}
        />
        <select
          aria-label="Unit"
          value={rule.freq}
          onChange={(e) => set({ freq: e.target.value as Freq }, ["byDay", "setPos", "monthDay", "month"])}
          className={small}
        >
          {UNITS.map((u) => (
            <option key={u.freq} value={u.freq}>{rule.interval === 1 ? u.one : u.many}</option>
          ))}
        </select>
      </div>

      {rule.freq === "WEEKLY" && (
        <div className="flex flex-col gap-1.5">
          <span className="text-muted">On</span>
          <div className="flex gap-1">
            {WEEKDAYS_SHORT.map((d, i) => {
              const on = rule.byDay?.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={d}
                  onClick={() => {
                    const days = on ? rule.byDay!.filter((x) => x !== i) : [...(rule.byDay ?? []), i];
                    set({ byDay: (days.length ? days : [anchorWd]).sort() });
                  }}
                  className={`flex size-9 items-center justify-center rounded-full text-xs font-semibold ${on ? "bg-accent text-accent-ink" : "bg-raised text-muted hover:text-ink"}`}
                >
                  {d[0]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rule.freq === "MONTHLY" && (
        <select
          aria-label="Monthly on"
          value={rule.setPos ? `pos:${rule.setPos}` : "day"}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "day") set({ monthDay: Number(anchor.slice(8, 10)) }, ["byDay", "setPos"]);
            else set({ byDay: [anchorWd], setPos: Number(v.slice(4)) }, ["monthDay"]);
          }}
          className={small}
        >
          <option value="day">Monthly on day {Number(anchor.slice(8, 10))}</option>
          {nth <= 4 && <option value={`pos:${nth}`}>Monthly on the {ORD[nth]} {WEEKDAYS_SHORT[anchorWd]}</option>}
          {last && <option value="pos:-1">Monthly on the last {WEEKDAYS_SHORT[anchorWd]}</option>}
        </select>
      )}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="pb-1.5 text-muted">Ends</legend>
        <label className="flex h-9 items-center gap-2">
          <input type="radio" name="ends" checked={ends === "never"} onChange={() => set({}, ["until", "count"])} className="accent-accent" />
          Never
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="ends"
            checked={ends === "until"}
            onChange={() => set({ until: preview[3] ?? anchor }, ["count"])}
            className="accent-accent"
          />
          On
          <input
            type="date"
            value={rule.until ?? ""}
            min={anchor}
            disabled={ends !== "until"}
            onChange={(e) => e.target.value && set({ until: e.target.value }, ["count"])}
            aria-label="End date"
            className={`${small} disabled:opacity-50`}
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="ends" checked={ends === "count"} onChange={() => set({ count: 10 }, ["until"])} className="accent-accent" />
          After
          <input
            type="number"
            min={1}
            max={999}
            value={rule.count ?? 10}
            disabled={ends !== "count"}
            onChange={(e) => set({ count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) }, ["until"])}
            aria-label="Occurrences"
            className={`${small} w-20 disabled:opacity-50`}
          />
          times
        </label>
      </fieldset>

      {preview.length > 0 && (
        <p className="text-xs text-dim">
          Next: <span className="text-muted">{preview.map((d) => formatShortDate(d, fmt)).join(" · ")}</span>
        </p>
      )}
    </div>
  );
}
