"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import {
  addMilestone, deleteMilestone, linkTask, saveReflection, setMilestoneDone, unlinkTask, updateGoal,
} from "@/app/goal-actions";
import { Diamond } from "@/components/diamond";
import { IconClose, IconPlus } from "@/components/icons";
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
  const doneCount = items.filter((m) => m.done).length;

  return (
    <>
      <div className="flex items-center justify-between gap-3 py-1.5 pr-2 pl-[18px]">
        <h2 className="font-semicond m-0 text-[15px]">
          Milestones {items.length > 0 && <span className="ml-1 text-[13px] font-semibold text-dim">{doneCount} of {items.length}</span>}
        </h2>
        <button onClick={() => setAdding(true)} className={btn.ghost}>+ Add milestone</button>
      </div>
      <ul className="flex flex-col">
        {items.map((m) => (
          <li key={m.id} className="group flex min-h-11 items-center gap-3 border-t border-rule pr-2 pl-[14px]">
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
              className="flex size-11 shrink-0 items-center justify-center"
            >
              <Diamond size={22} done={m.done} />
            </button>
            <span className={`flex-1 ${m.done ? "text-dim line-through" : ""}`}>{m.title}</span>
            {m.done && m.doneLabel && <span className="text-[13px] text-dim">{m.doneLabel}</span>}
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
      {!items.length && !adding && <p className="border-t border-rule px-[18px] py-3 text-[13px] text-dim">No milestones yet.</p>}
      {adding && (
        <form
          className="flex gap-2 border-t border-rule px-[18px] py-3"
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

const fmtNum = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
const pctOf = (v: number, target: number) => (target > 0 ? Math.max(0, Math.min(100, Math.round((v / target) * 100))) : 0);

/** "Update progress" for number goals: opens a side sheet (bottom sheet on phones) with a stepper. */
export function UpdateProgress({ id, current, target, unit }: { id: string; current: number; target: number; unit: string | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current);
  const [exact, setExact] = useState(false);
  const [pending, startTransition] = useTransition();
  const sheet = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const currency = !!unit && /^[₹$€£¥]$/.test(unit);
  const ofTarget = currency ? `of ${unit}${fmtNum(target)}` : `of ${fmtNum(target)}${unit ? ` ${unit}` : ""}`;

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    sheet.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const delta = value - current;
  const before = pctOf(current, target);
  const after = pctOf(value, target);
  const step = (n: number) => setValue((v) => Math.max(0, Math.round((v + n) * 100) / 100));
  const quick = "flex-1 h-10 rounded-[9px] border border-edge-2 bg-card font-bold hover:bg-raised";

  return (
    <>
      <button
        ref={trigger}
        onClick={() => { setValue(current); setExact(false); setOpen(true); }}
        className="inline-flex h-10 w-fit items-center gap-2 rounded-[9px] bg-accent px-4 font-bold text-accent-ink hover:bg-accent-hover"
      >
        <IconPlus size={16} strokeWidth={2.4} /> Update progress
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 sm:items-stretch sm:justify-end" onMouseDown={close}>
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-progress-title"
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-sheet flex max-h-[92dvh] w-full flex-col gap-[18px] overflow-y-auto rounded-t-2xl bg-panel px-6 pt-6 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[-20px_0_40px_-20px_rgba(20,20,20,.4)] sm:max-h-none sm:w-[440px] sm:rounded-none sm:px-7"
          >
            <div className="flex items-center justify-between">
              <h2 id="update-progress-title" className="m-0 text-[24px] font-extrabold" style={{ fontStretch: "75%" }}>Update progress</h2>
              <button type="button" aria-label="Close" onClick={close} className="flex size-9 items-center justify-center rounded-lg bg-bg text-ink hover:bg-active">
                <IconClose size={18} />
              </button>
            </div>

            <form
              className="flex flex-1 flex-col gap-[18px]"
              onSubmit={(e) => {
                e.preventDefault();
                if (!Number.isFinite(value)) return;
                startTransition(async () => {
                  await updateGoal(id, { current_value: value });
                  close();
                });
              }}
            >
              <div className="flex items-center justify-center gap-6 py-2">
                <button
                  type="button"
                  aria-label="Decrease"
                  onClick={() => step(-1)}
                  className="flex size-[52px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-card text-ink"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
                </button>
                <div className="flex min-w-0 flex-col items-center text-center">
                  {exact ? (
                    <input
                      type="number"
                      step="any"
                      autoFocus
                      value={Number.isFinite(value) ? value : ""}
                      onChange={(e) => setValue(e.target.value === "" ? 0 : Number(e.target.value))}
                      aria-label={`Current value ${ofTarget}`}
                      className="font-cond h-[84px] w-40 rounded-[9px] border border-edge-2 bg-raised px-2 text-center text-[64px] text-ink outline-none focus:border-blue"
                    />
                  ) : (
                    <output aria-live="polite" className="font-cond text-[72px] leading-[.85] sm:text-[96px]">
                      {currency ? unit : ""}{fmtNum(value)}
                    </output>
                  )}
                  <span className="mt-1.5 text-[15px] text-muted">{ofTarget}</span>
                </div>
                <button
                  type="button"
                  aria-label="Increase"
                  data-autofocus
                  onClick={() => step(1)}
                  className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-solid text-solid-ink"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              </div>

              <div>
                <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-[5px] bg-active">
                  <i className="bg-done" style={{ width: `${Math.min(before, after)}%` }} />
                  {after > before && <i className="bg-done-deep" style={{ width: `${after - before}%` }} />}
                </div>
                <div className="mt-2 flex justify-between gap-3 text-[14px]">
                  <span className="text-muted">
                    {delta === 0 ? "No change yet" : `${delta > 0 ? "+" : "−"}${fmtNum(Math.abs(delta))} since last update`}
                  </span>
                  <b>{before}% → {after}%</b>
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => step(2)} className={quick}>+2</button>
                <button type="button" onClick={() => step(5)} className={quick}>+5</button>
                <button type="button" aria-pressed={exact} onClick={() => setExact((x) => !x)} className={`${quick} flex-[2] font-semibold`}>
                  Set exact value
                </button>
              </div>

              <button disabled={pending || !Number.isFinite(value)} className="mt-auto h-[50px] rounded-[10px] bg-solid text-[16px] font-extrabold text-solid-ink hover:opacity-90 disabled:opacity-60">
                {pending ? "Saving…" : `Save · ${fmtNum(value)} ${ofTarget}`}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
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
      className={`${field} text-[14px] text-muted`}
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
        aria-label="Reflection"
        placeholder="What worked? What would you do differently?"
        className="resize-y rounded-[9px] border border-edge-2 bg-raised px-3 py-2.5 text-ink outline-none placeholder:text-dim focus:border-blue"
      />
      <div className="flex items-center gap-2">
        <button disabled={pending} className={btn.primary}>{pending ? "Saving…" : "Save"}</button>
        {saved && <span className="text-xs text-dim">Saved</span>}
      </div>
    </form>
  );
}
