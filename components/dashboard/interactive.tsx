"use client";

import Link from "next/link";
import { useFormat } from "@/components/format-context";
import { useToast } from "@/components/toast";
import { describeRule } from "@/lib/recurrence";
import { useOptimistic, useTransition } from "react";
import { setHabitToday, setTaskDone } from "@/app/actions";
import { IconCheck, IconRepeat, IconTarget } from "@/components/icons";
import type { HabitView, Priority, TaskView } from "@/lib/types";

const PRIORITY_LABEL: Record<Priority, string> = { high: "High", med: "Med", low: "Low" };
const PRIORITY_BADGE: Record<Priority, string> = {
  high: "text-warn-ink bg-warn/12",
  med: "text-med bg-med/10",
  low: "text-muted bg-raised",
};
const PRIORITY_RING: Record<Priority, string> = {
  high: "border-warn",
  med: "border-med",
  low: "border-ghost",
};

function useToggle(initial: boolean, commit: (next: boolean) => Promise<void>) {
  const [value, setOptimistic] = useOptimistic(initial);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const toggle = () =>
    startTransition(async () => {
      setOptimistic(!value);
      try {
        await commit(!value);
      } catch (err) {
        console.error(err);
        toast({ message: "Couldn’t save that. Check your connection and try again.", tone: "error" });
      }
    });
  return [value, toggle, pending] as const;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`w-11 shrink-0 rounded py-0.5 text-center text-[11px] font-medium ${PRIORITY_BADGE[priority]}`}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

function CheckCircle({ done, size, ring }: { done: boolean; size: number; ring: string }) {
  return done ? (
    <span className="flex items-center justify-center rounded-full bg-accent text-accent-ink" style={{ width: size, height: size }}>
      <IconCheck size={size - 6} strokeWidth={3} />
    </span>
  ) : (
    <span className={`rounded-full border-[1.5px] ${ring} transition-colors group-hover/check:border-accent`} style={{ width: size, height: size }} />
  );
}

/**
 * One task row.
 *  - "full": desktop row with goal, tags, due and priority
 *  - "compact": tablet row (no goal chip)
 *  - "phone": large touch target, priority shown as ring colour
 */
export function TaskRow({
  task, variant, last = false, href, selected = false,
}: { task: TaskView; variant: "full" | "compact" | "phone"; last?: boolean; href?: string; selected?: boolean }) {
  const toast = useToast();
  const fmt = useFormat();
  const [done, toggle, pending] = useToggle(task.done, async (next) => {
    await setTaskDone(task.id, next);
    if (next) {
      toast({
        message: task.recurrence ? `Completed “${task.title}” · next one scheduled` : `Completed “${task.title}”`,
        action: { label: "Undo", run: () => setTaskDone(task.id, false) },
      });
    }
  });
  const border = last ? "" : "border-b border-rule";
  const titleCls = done ? "text-dim line-through decoration-dim" : "";
  const title = (className: string) =>
    href ? (
      <Link href={href} scroll={false} className={`${className} hover:text-accent-hover`}>{task.title}</Link>
    ) : (
      <span className={className}>{task.title}</span>
    );

  if (variant === "phone") {
    return (
      <div className={`flex min-h-12 items-center gap-3 ${border}`}>
        <button
          onClick={toggle}
          disabled={pending}
          aria-label={`${done ? "Mark not done" : "Complete"}: ${task.title}`}
          aria-pressed={done}
          className="group/check -mx-3 flex size-11 shrink-0 items-center justify-center"
        >
          <CheckCircle done={done} size={20} ring={PRIORITY_RING[task.priority]} />
        </button>
        {title(`min-w-0 flex-1 truncate text-sm ${titleCls}`)}
        {task.dueShort && <span className={`font-mono text-xs ${task.overdue ? "text-warn" : "text-ink"}`}>{task.dueShort}</span>}
      </div>
    );
  }

  return (
    <div className={`flex min-h-[42px] items-center gap-3 ${border} ${selected ? "-mx-2 rounded-md bg-raised px-2" : ""}`}>
      <button
        onClick={toggle}
        disabled={pending}
        aria-label={`${done ? "Mark not done" : "Complete"}: ${task.title}`}
        aria-pressed={done}
        className="group/check -m-2 flex size-9 shrink-0 items-center justify-center"
      >
        <CheckCircle done={done} size={variant === "full" ? 18 : 20} ring="border-ghost" />
      </button>
      <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">
        {title(`truncate ${titleCls}`)}
        {task.recurrence && (
          <span role="img" aria-label={describeRule(task.recurrence, null, fmt)} title={describeRule(task.recurrence, null, fmt)} className="shrink-0 text-dim">
            <IconRepeat size={12} />
          </span>
        )}
        {variant === "full" && task.goalTitle && (
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-dim">
            <IconTarget size={12} />
            {task.goalTitle}
          </span>
        )}
        {task.subtasks && <span className="shrink-0 font-mono text-[11px] text-dim">{task.subtasks.done}/{task.subtasks.total}</span>}
      </span>
      {task.tags[0] && <span className="hidden shrink-0 font-mono text-[11px] text-dim min-[900px]:inline">#{task.tags[0]}</span>}
      <span className={`w-20 shrink-0 text-right font-mono text-xs ${task.overdue ? "text-warn" : ""}`}>{task.dueLabel}</span>
      <PriorityBadge priority={task.priority} />
    </div>
  );
}

/** Today's check-in button for a habit. */
export function HabitTodayToggle({ habit, variant }: { habit: HabitView; variant: "square" | "square-lg" | "circle" }) {
  const [done, toggle, pending] = useToggle(habit.todayDone, (next) => setHabitToday(habit.id, next));
  const label = `${habit.name} today, ${done ? "done" : "not done"}`;

  if (variant === "circle") {
    return (
      <button
        onClick={toggle}
        disabled={pending}
        aria-label={label}
        aria-pressed={done}
        className="flex min-w-0 flex-col items-center gap-1.5"
      >
        {done ? (
          <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-ink">
            <IconCheck size={20} strokeWidth={2.8} />
          </span>
        ) : (
          <span className="size-12 rounded-full border-[1.5px] border-ghost-2 bg-card" />
        )}
        <span className="w-full truncate text-center text-[11px] text-muted">{habit.shortName}</span>
      </button>
    );
  }

  const box = variant === "square-lg" ? 28 : 26;
  return (
    <button onClick={toggle} disabled={pending} aria-label={label} aria-pressed={done} className="flex h-11 w-full items-center justify-center">
      {done ? (
        <span
          className="flex items-center justify-center rounded-[7px] bg-accent text-accent-ink shadow-[0_0_0_2px_var(--color-card),0_0_0_3px_var(--color-accent)]"
          style={{ width: box, height: box }}
        >
          <IconCheck size={box / 2 + 1} strokeWidth={3} />
        </span>
      ) : (
        <span className="rounded-[7px] border-[1.5px] border-ghost hover:border-accent" style={{ width: box, height: box }} />
      )}
    </button>
  );
}
