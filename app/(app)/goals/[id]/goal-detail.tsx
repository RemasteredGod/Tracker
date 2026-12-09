"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  addMilestone, deleteGoal, deleteMilestone, linkTask, saveReflection, setMilestoneDone, unlinkTask, updateGoal,
} from "@/app/goal-actions";
import { Diamond } from "@/components/diamond";
import { IconClose } from "@/components/icons";
import { btn, field } from "@/components/ui";

export function MilestoneList({
  goalId, milestones,
}: { goalId: string; milestones: { id: string; title: string; done: boolean; doneLabel: string | null }[] }) {
  const [items, update] = useOptimistic(milestones, (state, { id, done }: { id: string; done: boolean }) =>
    state.map((m) => (m.id === id ? { ...m, done } : m)),
  );
  const [, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Milestones</h2>
        <button onClick={() => setAdding(true)} className={btn.ghost}>+ Add milestone</button>
      </div>
      <ul className="flex flex-col">
        {items.map((m, i) => (
          <li key={m.id} className={`group flex min-h-11 items-center gap-3 ${i < items.length - 1 ? "border-b border-rule" : ""}`}>
            <button
              type="button"
              aria-pressed={m.done}
              aria-label={m.title}
              onClick={() => {
                const done = !m.done;
                startTransition(async () => {
                  update({ id: m.id, done });
                  await setMilestoneDone(m.id, done);
                });
              }}
              className="-mx-1 flex size-11 shrink-0 items-center justify-center"
            >
              <Diamond size={26} done={m.done} color={m.done ? undefined : "var(--color-dim)"} />
            </button>
            <span className={`flex-1 ${m.done ? "text-dim line-through" : ""}`}>{m.title}</span>
            {m.done && m.doneLabel && <span className="font-mono text-[11px] text-dim">{m.doneLabel}</span>}
            <button
              onClick={() => confirm(`Delete “${m.title}”?`) && startTransition(() => deleteMilestone(m.id))}
              aria-label={`Delete ${m.title}`}
              className="flex size-8 items-center justify-center rounded text-dim opacity-0 group-hover:opacity-100 hover:text-warn focus:opacity-100"
            >
              <IconClose size={14} />
            </button>
          </li>
        ))}
      </ul>
      {!items.length && !adding && <p className="py-2 text-[13px] text-dim">No milestones yet.</p>}
      {adding && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = title.trim();
            if (!t) return;
            setTitle("");
            startTransition(() => addMilestone(goalId, t));
          }}
        >
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Milestone" className={field} aria-label="New milestone" />
          <button className={btn.primary}>Add</button>
          <button type="button" onClick={() => setAdding(false)} className={btn.ghost}>Done</button>
        </form>
      )}
    </>
  );
}

export function NumericUpdate({ id, current, target, unit }: { id: string; current: number; target: number; unit: string | null }) {
  const [value, setValue] = useState(String(current));
  const [pending, startTransition] = useTransition();
  const save = (n: number) => startTransition(() => updateGoal(id, { current_value: n }));
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(value);
        if (Number.isFinite(n)) save(n);
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted">Current value {unit ? `(${unit})` : ""} · target {target}</span>
        <input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} className={`${field} w-40`} />
      </label>
      <button disabled={pending} className={btn.primary}>{pending ? "Saving…" : "Update"}</button>
      <button type="button" disabled={pending} onClick={() => { const n = (Number(value) || 0) + 1; setValue(String(n)); save(n); }} className={btn.secondary}>+1</button>
    </form>
  );
}

export function LinkTaskForm({ goalId, tasks }: { goalId: string; tasks: { id: string; title: string; due_date: string | null }[] }) {
  const [pending, startTransition] = useTransition();
  if (!tasks.length) return null;
  return (
    <select
      aria-label="Link a task"
      value=""
      disabled={pending}
      onChange={(e) => e.target.value && startTransition(() => linkTask(goalId, e.target.value))}
      className={`${field} mt-1 text-[13px] text-muted`}
    >
      <option value="">+ Link a task…</option>
      {tasks.map((t) => (
        <option key={t.id} value={t.id}>{t.title}{t.due_date ? ` · ${t.due_date}` : ""}</option>
      ))}
    </select>
  );
}

export function UnlinkButton({ taskId, title }: { taskId: string; title: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => startTransition(() => unlinkTask(taskId))}
      aria-label={`Unlink ${title}`}
      title="Unlink from goal"
      className="flex size-7 items-center justify-center rounded text-dim opacity-0 group-hover:opacity-100 hover:text-warn focus:opacity-100"
    >
      <IconClose size={13} />
    </button>
  );
}

export function Reflection({ id, initial }: { id: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          await saveReflection(id, text);
          setSaved(true);
        });
      }}
    >
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setSaved(false); }}
        rows={4}
        placeholder="What worked? What would you do differently?"
        className="rounded-lg border border-edge-2 bg-card p-3 text-ink outline-none placeholder:text-dim focus:border-accent"
      />
      <div className="flex items-center gap-2">
        <button disabled={pending} className={btn.primary}>{pending ? "Saving…" : "Save"}</button>
        {saved && <span className="text-xs text-dim">Saved</span>}
      </div>
    </form>
  );
}

export function DeleteGoalButton({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => confirm(`Delete “${title}”? Linked tasks are kept.`) && startTransition(() => deleteGoal(id))}
      className={btn.danger}
    >
      Delete
    </button>
  );
}
