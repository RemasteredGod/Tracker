"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setTaskDone } from "@/app/actions";
import { createTask, deleteTask, restoreDue, restoreTasks, skipOccurrence, snoozeTask, updateTask, type TaskPatch } from "@/app/task-actions";
import { useToast } from "@/components/toast";
import { useFormat } from "@/components/format-context";
import { addDays, formatShortDate, formatTimeOfDay, startOfWeek } from "@/lib/dates";
import { Diamond } from "@/components/diamond";
import { IconCheck, IconClose } from "@/components/icons";
import { RepeatPicker } from "@/components/repeat-picker";
import { btn, field } from "@/components/ui";
import { clientToday } from "@/components/when-picker";
import type { TaskRow } from "@/lib/types";

const row = "grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 min-h-10";
const dt = "text-[14px] text-dim";
const kicker = "text-[12.5px] font-bold tracking-[.08em] uppercase";
const snooze = "h-7 rounded-[7px] bg-active px-2.5 text-[13px] font-semibold text-ink-2 hover:text-ink disabled:opacity-50";
const input = "h-9 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-semibold text-ink outline-none hover:border-edge focus:border-blue";

export function TaskDetail({
  task, subtasks, goals, closeHref,
}: { task: TaskRow; subtasks: TaskRow[]; goals: { id: string; title: string; status: string }[]; closeHref: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? "");
  const [tags, setTags] = useState(task.tags.map((t) => `#${t}`).join(" "));
  const [newSub, setNewSub] = useState("");
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const fmt = useFormat();
  const today = clientToday();

  const moveTo = (to: string, label: string) =>
    startTransition(async () => {
      const before = { id: task.id, due_date: task.due_date };
      await snoozeTask(task.id, to);
      toast({ message: `Moved to ${label}`, action: { label: "Undo", run: () => restoreDue([before]) } });
    });

  const skip = () =>
    startTransition(async () => {
      const before = { id: task.id, due_date: task.due_date, recurrence: task.recurrence };
      const res = await skipOccurrence(task.id);
      if (!res.ok) return setError(res.error);
      toast({ message: `Skipped · next one ${formatShortDate(res.date, fmt)}`, action: { label: "Undo", run: () => restoreDue([before]) } });
    });

  const save = (patch: TaskPatch) =>
    startTransition(async () => {
      try {
        setError(null);
        await updateTask(task.id, patch);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save.");
      }
    });

  const setStatus = (status: "todo" | "doing" | "done") =>
    startTransition(async () => {
      if (status === "done") await setTaskDone(task.id, true);
      else if (task.status === "done") {
        await setTaskDone(task.id, false);
        if (status === "doing") await updateTask(task.id, { status });
      } else await updateTask(task.id, { status });
    });

  const done = task.status === "done";
  const subDone = subtasks.filter((s) => s.status === "done").length;

  return (
    <>
      {/* Backdrop on smaller screens */}
      <Link href={closeHref} scroll={false} aria-label="Close details" className="fixed inset-0 z-40 bg-black/50 min-[1280px]:hidden" />
      <aside
        aria-label="Task details"
        className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col gap-4 overflow-y-auto rounded-t-[20px] border border-edge bg-card px-[22px] pt-5 pb-[max(20px,env(safe-area-inset-bottom))] text-sm sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-[420px] sm:rounded-none sm:border-y-0 sm:border-r-0 min-[1280px]:sticky min-[1280px]:top-0 min-[1280px]:h-dvh min-[1280px]:w-[360px] min-[1280px]:shrink-0"
      >
        <div className="flex items-center gap-2">
          <span className={`${kicker} min-w-0 truncate ${task.due_date && task.due_date <= today && !done ? "text-warn-ink" : "text-dim"}`}>
            Task ·{" "}
            {task.due_date ? `${formatShortDate(task.due_date, fmt)} ${task.due_date.slice(0, 4)}${task.due_time ? ` · ${formatTimeOfDay(task.due_time, fmt)}` : ""}` : "No due date"}
          </span>
          <span className="flex-1" />
          <Link href={closeHref} scroll={false} aria-label="Close details" className={btn.icon}>
            <IconClose size={18} />
          </Link>
        </div>

        <div className="flex items-start gap-2.5">
          <button
            onClick={() => setStatus(done ? "todo" : "done")}
            disabled={pending}
            aria-label={done ? "Mark not done" : "Complete task"}
            aria-pressed={done}
            className="mt-1 flex size-6 shrink-0 items-center justify-center"
          >
            <Diamond size={22} done={done} color={done ? undefined : task.priority === "high" ? "var(--color-accent)" : "var(--color-ink)"} />
          </button>
          <textarea
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== task.title && save({ title })}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
            aria-label="Title"
            rows={2}
            className={`min-w-0 flex-1 resize-none rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[22px] leading-[1.2] font-bold outline-none hover:border-edge focus:border-blue ${done ? "text-dim line-through" : ""}`}
          />
        </div>

        <button onClick={() => setStatus(done ? "todo" : "done")} disabled={pending} className={`${btn.primary} h-11 shrink-0`}>
          {!done && <IconCheck size={16} />}
          {done ? "Mark not done" : "Mark done"}
        </button>

        <dl className="flex flex-col">
          <div className={row}>
            <dt className={dt}>Status</dt>
            <dd>
              <select value={task.status} onChange={(e) => setStatus(e.target.value as "todo")} className={input} aria-label="Status">
                <option value="todo">To do</option>
                <option value="doing">In progress</option>
                <option value="done">Done</option>
              </select>
            </dd>
          </div>
          <div className={row}>
            <dt className={dt}>Due</dt>
            <dd className="flex gap-1">
              <input type="date" defaultValue={task.due_date ?? ""} onChange={(e) => save({ due_date: e.target.value || null })} className={input} aria-label="Due date" />
              <input type="time" defaultValue={task.due_time?.slice(0, 5) ?? ""} onChange={(e) => save({ due_time: e.target.value || null })} className={`${input} w-28`} aria-label="Due time" />
            </dd>
          </div>
          {!done && (
            <div className="-mt-1 flex flex-wrap gap-1.5 pl-[108px]" aria-label="Move due date" role="group">
              <button type="button" disabled={pending} onClick={() => moveTo(addDays(today, 1), "tomorrow")} className={snooze}>Tomorrow</button>
              <button type="button" disabled={pending} onClick={() => moveTo(addDays(startOfWeek(today), 7), "next week")} className={snooze}>Next week</button>
              {task.recurrence && (
                <button type="button" disabled={pending} onClick={skip} className={snooze}>Skip this one</button>
              )}
            </div>
          )}
          {task.due_time && (
            <div className={row}>
              <dt className={dt}>Remind me</dt>
              <dd>
                <select
                  value={task.reminder_offset ?? ""}
                  onChange={(e) => save({ reminder_offset: e.target.value === "" ? null : Number(e.target.value) })}
                  className={input}
                  aria-label="Reminder"
                >
                  <option value="">No reminder</option>
                  <option value="0">At the time</option>
                  <option value="5">5 min before</option>
                  <option value="10">10 min before</option>
                  <option value="15">15 min before</option>
                  <option value="30">30 min before</option>
                  <option value="60">1 hour before</option>
                  <option value="120">2 hours before</option>
                  <option value="1440">1 day before</option>
                </select>
              </dd>
            </div>
          )}
          <div className={row}>
            <dt className={dt}>Priority</dt>
            <dd>
              <select value={task.priority} onChange={(e) => save({ priority: e.target.value as "low" })} className={`${input} ${task.priority === "high" ? "text-warn-ink" : ""}`} aria-label="Priority">
                <option value="high">High</option>
                <option value="med">Med</option>
                <option value="low">Low</option>
              </select>
            </dd>
          </div>
          <div className="grid min-h-10 grid-cols-[96px_minmax(0,1fr)] items-start gap-3">
            <dt className={`${dt} pt-2.5`}>Repeat</dt>
            <dd className="min-w-0 py-0.5">
              <RepeatPicker value={task.recurrence} anchor={task.due_date ?? clientToday()} onChange={(rule) => save({ recurrence: rule })} />
            </dd>
          </div>
          <div className={row}>
            <dt className={dt}>Goal</dt>
            <dd className="flex items-center gap-1">
              <select value={task.goal_id ?? ""} onChange={(e) => save({ goal_id: e.target.value || null })} className={input} aria-label="Goal">
                <option value="">None</option>
                {goals.filter((g) => g.status === "active" || g.id === task.goal_id).map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
              {task.goal_id && <Link href={`/goals/${task.goal_id}`} className="shrink-0 px-1 text-[13px] font-semibold text-blue hover:underline">Open</Link>}
            </dd>
          </div>
          <div className={row}>
            <dt className={dt}>Tags</dt>
            <dd>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                onBlur={() => save({ tags: tags.split(/[\s,]+/) })}
                placeholder="#work #health"
                className={`${input} text-[13px]`}
                aria-label="Tags"
              />
            </dd>
          </div>
        </dl>

        <section aria-label="Subtasks" className="flex flex-col gap-0.5 border-t border-rule pt-3.5">
          <div className="mb-1 flex items-baseline gap-2">
            <h3 className="text-[15px] font-bold">Subtasks</h3>
            {subtasks.length > 0 && <span className="ml-auto font-semibold text-dim">{subDone}/{subtasks.length}</span>}
          </div>
          {subtasks.map((s) => (
            <div key={s.id} className="group -ml-2.5 flex min-h-9 items-center gap-1">
              <button type="button" aria-pressed={s.status === "done"} aria-label={s.title} onClick={() => startTransition(() => setTaskDone(s.id, s.status !== "done"))} className="flex size-9 shrink-0 items-center justify-center">
                <Diamond size={18} done={s.status === "done"} color={s.status === "done" ? undefined : "var(--color-ink)"} />
              </button>
              <span className={`flex-1 text-[14px] ${s.status === "done" ? "text-dim line-through" : ""}`}>{s.title}</span>
              <button
                onClick={() =>
                  startTransition(async () => {
                    const rows = await deleteTask(s.id);
                    toast({ message: `Deleted “${s.title}”`, action: { label: "Undo", run: () => restoreTasks(rows) } });
                  })
                }
                aria-label={`Delete ${s.title}`}
                className="flex size-7 items-center justify-center rounded text-dim opacity-0 group-hover:opacity-100 hover:text-warn focus:opacity-100"
              >
                <IconClose size={14} />
              </button>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const t = newSub.trim();
              if (!t) return;
              setNewSub("");
              startTransition(async () => {
                await createTask({ title: t, parent_id: task.id });
              });
            }}
          >
            <input value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="+ Add a subtask" className={`${field} mt-1 h-9`} aria-label="New subtask" />
          </form>
        </section>

        <label className="flex flex-col gap-1.5 border-t border-rule pt-3.5">
          <span className="text-[15px] font-bold">Notes</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== (task.notes ?? "") && save({ notes })}
            rows={4}
            placeholder="Add notes"
            className="rounded-[9px] border border-edge bg-card p-3 text-[14px] text-ink-2 outline-none placeholder:text-dim focus:border-blue"
          />
        </label>

        {error && <p className="text-xs text-warn-ink">{error}</p>}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-rule pt-3 text-[12px] text-dim">
          <span>
            {task.created_at && `Created ${task.created_at.slice(0, 10)}`}
            {pending && " · saving…"}
          </span>
          <button
            onClick={() => {
              startTransition(async () => {
                const rows = await deleteTask(task.id);
                router.replace(closeHref, { scroll: false });
                toast({ message: `Deleted “${task.title}”`, action: { label: "Undo", run: () => restoreTasks(rows) } });
              });
            }}
            className={btn.danger}
          >
            Delete
          </button>
        </div>
      </aside>
    </>
  );
}
