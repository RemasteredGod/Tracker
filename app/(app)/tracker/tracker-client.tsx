"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import {
  archiveHabit, createHabit, createMetric, deleteHabit, deleteMetric, logMetric, setHabitLog, updateHabit, type HabitInput,
} from "@/app/habit-actions";
import { Dialog, Label } from "@/components/dialog";
import { Diamond } from "@/components/diamond";
import { IconClose, IconPlus } from "@/components/icons";
import { btn, field } from "@/components/ui";

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** Round check-in mark for one habit on one day (round = habit, square = task). */
export function HabitDayCell({
  habitId, date, done, today = false, size = "md", label,
}: { habitId: string; date: string; done: boolean; today?: boolean; size?: "md" | "lg" | "xl"; label: string }) {
  const [value, setValue] = useOptimistic(done);
  const [pending, startTransition] = useTransition();
  const toggle = () =>
    startTransition(async () => {
      setValue(!value);
      await setHabitLog(habitId, date, !value);
    });

  return (
    <button
      onClick={toggle}
      disabled={pending}
      aria-label={`${label}, ${value ? "done" : "not done"}`}
      aria-pressed={value}
      className={`flex shrink-0 items-center justify-center ${size === "md" ? "h-10 w-10" : "size-11"}`}
    >
      <Diamond
        round
        size={size === "xl" ? 40 : size === "lg" ? 36 : 26}
        done={value}
        color={value ? undefined : today ? "var(--color-dim)" : undefined}
      />
    </button>
  );
}

type Freq = "daily" | "days" | "weekly";

function HabitForm({ initial, onSubmit, submitLabel }: { initial?: HabitInput; onSubmit: (v: HabitInput) => Promise<void>; submitLabel: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [shortName, setShortName] = useState(initial?.short_name ?? "");
  const [freq, setFreq] = useState<Freq>(initial?.target_per_week ? "weekly" : initial?.days?.length ? "days" : "daily");
  const [days, setDays] = useState<number[]>(initial?.days ?? [0, 1, 2, 3, 4]);
  const [target, setTarget] = useState(initial?.target_per_week ?? 3);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            await onSubmit({
              name,
              short_name: shortName,
              days: freq === "days" ? days : null,
              target_per_week: freq === "weekly" ? target : null,
            });
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't save.");
          }
        });
      }}
    >
      <div className="grid grid-cols-[1fr_140px] gap-3">
        <Label text="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Read 30 min" className={field} />
        </Label>
        <Label text="Short label">
          <input value={shortName} onChange={(e) => setShortName(e.target.value)} placeholder="Read" className={field} />
        </Label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1.5 text-[13px] font-medium text-muted">Frequency</legend>
        <div className="flex flex-wrap gap-2">
          {([["daily", "Every day"], ["days", "Specific days"], ["weekly", "Times per week"]] as const).map(([v, l]) => (
            <label key={v} className={`flex h-9 cursor-pointer items-center rounded-lg border px-3 text-[13px] ${freq === v ? "border-ink bg-active font-semibold text-ink" : "border-edge text-muted"}`}>
              <input type="radio" name="freq" checked={freq === v} onChange={() => setFreq(v)} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
        {freq === "days" && (
          <div className="flex gap-1.5">
            {DAY_LETTERS.map((l, i) => {
              const on = days.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}
                  onClick={() => setDays((d) => (on ? d.filter((x) => x !== i) : [...d, i]))}
                  className={`size-10 rounded-lg text-[13px] font-semibold ${on ? "bg-solid text-solid-ink" : "border border-edge text-muted"}`}
                >
                  {l}
                </button>
              );
            })}
          </div>
        )}
        {freq === "weekly" && (
          <label className="flex items-center gap-2 text-[13px] text-muted">
            <input type="number" min={1} max={7} value={target} onChange={(e) => setTarget(Number(e.target.value))} className={`${field} w-20!`} />
            times a week
          </label>
        )}
      </fieldset>
      {error && <p className="text-xs text-warn-ink">{error}</p>}
      <button disabled={pending || !name.trim() || (freq === "days" && !days.length)} className={`${btn.primary} h-11!`}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

export function NewHabitButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-accent px-4 font-bold text-accent-ink hover:bg-accent-hover"
      >
        <IconPlus size={16} strokeWidth={2.4} /> <span><span className="sr-only">New </span>Habit</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New habit">
        <HabitForm submitLabel="Add habit" onSubmit={async (v) => { await createHabit(v); setOpen(false); }} />
      </Dialog>
    </>
  );
}

export function HabitMenu({ habit }: { habit: HabitInput & { id: string } }) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  return (
    <div ref={ref} className="relative flex justify-end">
      <button onClick={() => setMenu((m) => !m)} aria-label={`${habit.name} options`} aria-expanded={menu} className={btn.icon}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
      </button>
      {menu && (
        <div role="menu" className="absolute top-9 right-0 z-20 flex w-40 flex-col rounded-lg border border-edge bg-panel p-1 shadow-xl">
          <button role="menuitem" onClick={() => { setMenu(false); setEditing(true); }} className="h-9 rounded-md px-3 text-left hover:bg-raised">Edit</button>
          <button role="menuitem" onClick={() => { setMenu(false); startTransition(() => archiveHabit(habit.id)); }} className="h-9 rounded-md px-3 text-left hover:bg-raised">Archive</button>
          <button
            role="menuitem"
            onClick={() => { setMenu(false); if (confirm(`Delete “${habit.name}” and all its history?`)) startTransition(() => deleteHabit(habit.id)); }}
            className="h-9 rounded-md px-3 text-left text-warn-ink hover:bg-raised"
          >
            Delete
          </button>
        </div>
      )}
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit habit">
        <HabitForm initial={habit} submitLabel="Save" onSubmit={async (v) => { await updateHabit(habit.id, v); setEditing(false); }} />
      </Dialog>
    </div>
  );
}

export function MetricRow({ metric }: { metric: { id: string; name: string; unit: string | null; today: number | null; series: (number | null)[] } }) {
  const [value, setValue] = useState(metric.today?.toString() ?? "");
  const [pending, startTransition] = useTransition();
  const nums = metric.series.filter((v): v is number => v !== null);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const save = () => {
    const trimmed = value.trim();
    const n = trimmed === "" ? null : Number(trimmed);
    if (n !== null && !Number.isFinite(n)) return;
    if (n === metric.today) return;
    startTransition(() => logMetric(metric.id, n));
  };

  return (
    <div className="group flex flex-wrap items-center gap-3 border-b border-rule py-2 last:border-0 sm:flex-nowrap">
      <span className="w-32 shrink-0 truncate font-medium">{metric.name}{metric.unit && <span className="ml-1 text-xs font-normal text-dim">{metric.unit}</span>}</span>
      <input
        type="number"
        step="any"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        placeholder="today"
        aria-label={`${metric.name} today`}
        className={`${field} h-9! w-24! ${pending ? "opacity-60" : ""}`}
      />
      <div className="flex h-8 flex-1 items-end gap-[3px]" role="img" aria-label={`${metric.name}, last 14 days`}>
        {metric.series.map((v, i) => (
          <span
            key={i}
            title={v === null ? "no entry" : String(v)}
            className={`flex-1 rounded-t-sm ${v === null ? "h-px bg-edge" : i === metric.series.length - 1 ? "bg-solid" : "bg-ghost-2"}`}
            style={v === null ? undefined : { height: `${max === min ? 60 : 20 + ((v - min) / (max - min)) * 80}%` }}
          />
        ))}
      </div>
      <button
        onClick={() => confirm(`Delete “${metric.name}” and its history?`) && startTransition(() => deleteMetric(metric.id))}
        aria-label={`Delete ${metric.name}`}
        className="flex size-8 items-center justify-center rounded text-dim opacity-0 group-hover:opacity-100 hover:text-warn focus:opacity-100"
      >
        <IconClose size={14} />
      </button>
    </div>
  );
}

export function NewMetricForm() {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap gap-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        startTransition(async () => {
          await createMetric(name, unit);
          setName("");
          setUnit("");
        });
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="+ New number, e.g. Sleep" aria-label="New tracker name" className={`${field} h-9! max-w-56 flex-1`} />
      <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="unit" aria-label="Unit" className={`${field} h-9! w-24!`} />
      <button disabled={pending || !name.trim()} className={btn.secondary}>Add</button>
    </form>
  );
}
