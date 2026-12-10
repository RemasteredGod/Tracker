"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setTaskDone } from "@/app/actions";
import { updateTask } from "@/app/task-actions";
import { PriorityBadge } from "@/components/dashboard/interactive";
import { IconRepeat } from "@/components/icons";
import type { TaskView } from "@/lib/types";

type Status = "todo" | "doing" | "done";

export function Board({
  columns, hrefs,
}: { columns: { status: Status; label: string; tasks: TaskView[] }[]; hrefs: Record<string, string> }) {
  const [, startTransition] = useTransition();
  const [over, setOver] = useState<Status | null>(null);
  const [cols, move] = useOptimistic(columns, (state, { id, to }: { id: string; to: Status }) => {
    const task = state.flatMap((c) => c.tasks).find((t) => t.id === id);
    if (!task) return state;
    return state.map((c) => ({
      ...c,
      tasks: c.status === to ? [{ ...task, status: to, done: to === "done" }, ...c.tasks.filter((t) => t.id !== id)] : c.tasks.filter((t) => t.id !== id),
    }));
  });

  const moveTask = (id: string, from: Status, to: Status) => {
    if (from === to) return;
    startTransition(async () => {
      move({ id, to });
      if (to === "done") await setTaskDone(id, true);
      else if (from === "done") {
        await setTaskDone(id, false);
        if (to === "doing") await updateTask(id, { status: "doing" });
      } else await updateTask(id, { status: to });
    });
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {cols.map((col) => (
        <section
          key={col.status}
          aria-label={col.label}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(col.status);
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const [id, from] = e.dataTransfer.getData("text/plain").split("|");
            if (id) moveTask(id, from as Status, col.status);
          }}
          className={`flex min-h-40 flex-col gap-2 overflow-hidden rounded-xl border bg-card pb-3 ${over === col.status ? "border-ink shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-edge"}`}
        >
          <div className="mb-1 flex items-center justify-between border-b border-rule px-4 py-2.5">
            <h2 className="text-[12.5px] font-extrabold tracking-[.08em] text-muted uppercase">{col.label}</h2>
            <span className="text-[12.5px] font-extrabold text-muted">{col.tasks.length}</span>
          </div>
          {col.tasks.map((t) => (
            <article
              key={t.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", `${t.id}|${col.status}`)}
              className={`mx-3 flex cursor-grab flex-col gap-2 rounded-lg p-3 active:cursor-grabbing ${t.done ? "bg-raised shadow-[inset_0_0_0_1.5px_var(--color-edge)]" : t.overdue || t.priority === "high" ? "bg-accent-soft shadow-[inset_0_0_0_1.5px_var(--color-accent)]" : "bg-card shadow-[inset_0_0_0_1.5px_var(--color-ink)]"}`}
            >
              <Link href={hrefs[t.id] ?? "/tasks"} scroll={false} className={`text-[14px] leading-tight font-semibold hover:text-accent-hover ${t.done ? "text-dim line-through" : ""}`}>
                {t.title}
              </Link>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-dim">
                {t.dueLabel && <span className={`font-bold ${t.overdue ? "text-warn-ink" : "text-muted"}`}>{t.dueLabel}</span>}
                {t.recurrence && <IconRepeat size={11} />}
                {t.subtasks && <span>{t.subtasks.done}/{t.subtasks.total}</span>}
                {t.tags.slice(0, 2).map((g) => (
                  <span key={g} className="rounded-md bg-active px-1.5 font-semibold text-ink-2">#{g}</span>
                ))}
                <span className="ml-auto">
                  <PriorityBadge priority={t.priority} />
                </span>
              </div>
              {/* Touch devices can't drag: offer a status picker */}
              <select
                aria-label={`Move ${t.title}`}
                value={col.status}
                onChange={(e) => moveTask(t.id, col.status, e.target.value as Status)}
                className="h-11 rounded-[9px] border border-edge bg-card px-2 text-[13px] text-muted md:hidden"
              >
                <option value="todo">To do</option>
                <option value="doing">In progress</option>
                <option value="done">Done</option>
              </select>
            </article>
          ))}
          {!col.tasks.length && <p className="mx-3 rounded-lg border-[1.5px] border-dashed border-edge-2 py-4 text-center text-[13px] text-dim">Drop tasks here</p>}
        </section>
      ))}
    </div>
  );
}
