"use client";

import { useState, useTransition } from "react";
import { createGoal, setGoalStatus, updateGoal, type GoalInput } from "@/app/goal-actions";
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
        <textarea value={v.description} onChange={(e) => set("description", e.target.value)} rows={2} placeholder="Why this matters (optional)" className={`${field} h-auto py-2`} />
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
              <label key={value} className={`flex cursor-pointer flex-col gap-0.5 rounded-lg border p-2.5 ${v.type === value ? "border-accent bg-accent/8" : "border-edge"}`}>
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
          <textarea value={milestones} onChange={(e) => setMilestones(e.target.value)} rows={3} placeholder={"Outline\nFirst draft\nShip it"} className={`${field} h-auto py-2`} />
        </Label>
      )}
      <Label text="Target date">
        <input type="date" value={v.target_date} onChange={(e) => set("target_date", e.target.value)} className={field} />
      </Label>
      {error && <p className="text-xs text-warn-ink">{error}</p>}
      <button type="submit" disabled={pending || !v.title.trim()} className={`${btn.primary} h-11`}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

export function NewGoalButton({ variant = "button" }: { variant?: "button" | "card" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === "card" ? (
        <button
          onClick={() => setOpen(true)}
          className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-ghost-3 text-muted hover:border-accent hover:text-ink"
        >
          <span className="flex items-center gap-1.5 font-medium"><IconPlus size={16} /> New goal</span>
          <span className="text-xs text-dim">Milestones, a number, or linked tasks</span>
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className={btn.primary}>
          <IconPlus size={16} strokeWidth={2.2} /> New goal
        </button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="New goal" wide>
        <GoalForm submitLabel="Create goal" onSubmit={(v, ms) => createGoal({ ...toInput(v), title: v.title, milestones: ms })} />
      </Dialog>
    </>
  );
}

export function EditGoalButton({ id, initial }: { id: string; initial: GoalFormValues }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={btn.secondary}>Edit</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Edit goal" wide>
        <GoalForm
          initial={initial}
          submitLabel="Save"
          onSubmit={async (v) => {
            await updateGoal(id, toInput(v));
            setOpen(false);
          }}
        />
      </Dialog>
    </>
  );
}

export function GoalStatusButton({
  id, status, label, variant = "secondary",
}: { id: string; status: "active" | "paused" | "completed" | "dropped"; label: string; variant?: keyof typeof btn }) {
  const [pending, startTransition] = useTransition();
  return (
    <button disabled={pending} onClick={() => startTransition(() => setGoalStatus(id, status))} className={variant === "secondary" && label === "Resume" ? "h-7 rounded-md border border-edge px-2.5 text-xs text-ink hover:bg-raised" : btn[variant]}>
      {label}
    </button>
  );
}
