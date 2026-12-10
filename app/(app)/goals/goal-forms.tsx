"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createGoal, deleteGoal, setGoalStatus, updateGoal, type GoalInput } from "@/app/goal-actions";
import { Dialog, Label } from "@/components/dialog";
import { IconPlus } from "@/components/icons";
import { btn, field } from "@/components/ui";

export const CATEGORIES = ["health", "career", "finance", "learning", "personal"];

type Type = "milestone" | "numeric" | "tasks";

export interface GoalFormValues {
  title: string;
  description: string;
  category: string;
  type: Type;
  timeframe: "weekly" | "monthly" | "quarterly" | "yearly";
  target_date: string;
  target_value: string;
  current_value: string;
  unit: string;
}

const EMPTY: GoalFormValues = {
  title: "", description: "", category: "personal", type: "milestone", timeframe: "quarterly",
  target_date: "", target_value: "", current_value: "0", unit: "",
};

function toInput(v: GoalFormValues): GoalInput {
  return {
    title: v.title,
    description: v.description,
    category: v.category,
    type: v.type,
    timeframe: v.timeframe,
    target_date: v.target_date || null,
    target_value: v.type === "numeric" && v.target_value ? Number(v.target_value) : null,
    current_value: v.type === "numeric" ? Number(v.current_value) || 0 : undefined,
    unit: v.type === "numeric" ? v.unit : null,
  };
}

export function GoalForm({
  initial = EMPTY, submitLabel, onSubmit, allowTypeChange = true,
}: { initial?: GoalFormValues; submitLabel: string; onSubmit: (v: GoalFormValues, milestones: string[]) => Promise<void>; allowTypeChange?: boolean }) {
  const [v, setV] = useState(initial);
  const [milestones, setMilestones] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof GoalFormValues>(k: K, val: GoalFormValues[K]) => setV((s) => ({ ...s, [k]: val }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            setError(null);
            await onSubmit(v, milestones.split("\n"));
          } catch (err) {
            // redirect() throws a special error that must propagate
            if (err && typeof err === "object" && "digest" in err && String((err as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw err;
            setError(err instanceof Error ? err.message : "Couldn't save.");
          }
        });
      }}
    >
      <Label text="Title">
        <input value={v.title} onChange={(e) => set("title", e.target.value)} required placeholder="Read 24 books" className={field} />
      </Label>
      <Label text="Description">
        <textarea value={v.description} onChange={(e) => set("description", e.target.value)} rows={2} placeholder="Why this matters (optional)" className={`${field} h-auto! py-2`} />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Category">
          <input value={v.category} onChange={(e) => set("category", e.target.value)} list="goal-categories" className={field} />
          <datalist id="goal-categories">
            {CATEGORIES.map((c) => <option key={c} value={c} />)}
          </datalist>
        </Label>
        <Label text="Timeframe">
          <select value={v.timeframe} onChange={(e) => set("timeframe", e.target.value as GoalFormValues["timeframe"])} className={field}>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="yearly">Yearly</option>
          </select>
        </Label>
      </div>
      {allowTypeChange && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="pb-1.5 text-[13px] font-medium text-muted">Track progress by</legend>
          <div className="grid grid-cols-3 gap-2">
            {([
              ["milestone", "Milestones", "A checklist"],
              ["numeric", "A number", "e.g. 19 / 24"],
              ["tasks", "Linked tasks", "Done tasks count"],
            ] as const).map(([value, label, hint]) => (
              <label key={value} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border p-2.5 ${v.type === value ? "border-ink bg-active" : "border-edge"}`}>
                <input type="radio" name="type" value={value} checked={v.type === value} onChange={() => set("type", value)} className="sr-only" />
                <span className="text-[13px] font-medium">{label}</span>
                <span className="text-[11px] text-dim">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {v.type === "numeric" && (
        <div className="grid grid-cols-3 gap-3">
          <Label text="Current">
            <input type="number" step="any" value={v.current_value} onChange={(e) => set("current_value", e.target.value)} className={field} />
          </Label>
          <Label text="Target">
            <input type="number" step="any" value={v.target_value} onChange={(e) => set("target_value", e.target.value)} required className={field} />
          </Label>
          <Label text="Unit">
            <input value={v.unit} onChange={(e) => set("unit", e.target.value)} placeholder="books, ₹, km" className={field} />
          </Label>
        </div>
      )}
      {v.type === "milestone" && allowTypeChange && submitLabel === "Create goal" && (
        <Label text="Milestones (one per line)">
          <textarea value={milestones} onChange={(e) => setMilestones(e.target.value)} rows={3} placeholder={"Outline\nFirst draft\nShip it"} className={`${field} h-auto! py-2`} />
        </Label>
      )}
      <Label text="Target date">
        <input type="date" value={v.target_date} onChange={(e) => set("target_date", e.target.value)} className={field} />
      </Label>
      {error && <p className="text-xs text-warn-ink">{error}</p>}
      <button type="submit" disabled={pending || !v.title.trim()} className={`${btn.primary} h-11!`}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

/** Track-red action button (Add a goal). */
const accentBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-accent px-4 font-bold text-accent-ink hover:bg-accent-hover disabled:opacity-60";

export function NewGoalButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={accentBtn}>
        <IconPlus size={16} strokeWidth={2.4} /> Add a goal
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New goal" wide>
        <GoalForm submitLabel="Create goal" onSubmit={(v, ms) => createGoal({ ...toInput(v), title: v.title, milestones: ms })} />
      </Dialog>
    </>
  );
}

type Status = "active" | "paused" | "completed" | "dropped";

/** Goal detail header: "Mark complete" for active goals plus a ⋯ menu (edit, pause/resume/reopen, delete). */
export function GoalActions({ id, title, status, initial }: { id: string; title: string; status: Status; initial: GoalFormValues }) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const run = (fn: () => Promise<void>) => {
    setMenu(false);
    startTransition(fn);
  };
  const item = "h-9 rounded-md px-3 text-left hover:bg-raised disabled:opacity-60";

  return (
    <div ref={ref} className="relative flex shrink-0 items-center gap-2">
      {status === "active" && (
        <button disabled={pending} onClick={() => run(() => setGoalStatus(id, "completed"))} className={btn.secondary}>
          Mark complete
        </button>
      )}
      <button
        onClick={() => setMenu((m) => !m)}
        aria-label="Goal actions"
        aria-haspopup="menu"
        aria-expanded={menu}
        className="flex size-[38px] items-center justify-center rounded-[9px] border border-edge bg-card text-ink hover:bg-raised"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
      </button>
      {menu && (
        <div role="menu" className="absolute top-11 right-0 z-20 flex w-44 flex-col rounded-lg border border-edge bg-panel p-1 shadow-xl">
          <button role="menuitem" onClick={() => { setMenu(false); setEditing(true); }} className={item}>Edit</button>
          {status === "active" && <button role="menuitem" disabled={pending} onClick={() => run(() => setGoalStatus(id, "paused"))} className={item}>Pause</button>}
          {status === "paused" && <button role="menuitem" disabled={pending} onClick={() => run(() => setGoalStatus(id, "active"))} className={item}>Resume</button>}
          {status === "paused" && <button role="menuitem" disabled={pending} onClick={() => run(() => setGoalStatus(id, "completed"))} className={item}>Mark complete</button>}
          {(status === "completed" || status === "dropped") && <button role="menuitem" disabled={pending} onClick={() => run(() => setGoalStatus(id, "active"))} className={item}>Reopen</button>}
          <button
            role="menuitem"
            disabled={pending}
            onClick={() => { setMenu(false); if (confirm(`Delete “${title}”? Linked tasks are kept.`)) startTransition(() => deleteGoal(id)); }}
            className={`${item} text-warn-ink`}
          >
            Delete
          </button>
        </div>
      )}
      <Dialog open={editing} onClose={() => setEditing(false)} title="Edit goal" wide>
        <GoalForm
          initial={initial}
          submitLabel="Save"
          onSubmit={async (v) => {
            await updateGoal(id, toInput(v));
            setEditing(false);
          }}
        />
      </Dialog>
    </div>
  );
}

export function GoalStatusButton({ id, status, label }: { id: string; status: Status; label: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => startTransition(() => setGoalStatus(id, status))}
      className="h-7 shrink-0 rounded-md border border-edge-2 bg-card px-2.5 text-xs font-semibold text-ink hover:bg-raised disabled:opacity-60"
    >
      {label}
    </button>
  );
}
