"use client";

import Link from "next/link";
import { useFormat } from "@/components/format-context";
import { useToast } from "@/components/toast";
import { describeRule } from "@/lib/recurrence";
import { useOptimistic, useTransition } from "react";
import { setHabitToday, setTaskDone } from "@/app/actions";
import { Diamond } from "@/components/diamond";
import { IconRepeat, IconTarget } from "@/components/icons";
import type { HabitView, Priority, TaskView } from "@/lib/types";

const PRIORITY_LABEL: Record<Priority, string> = { high: "High", med: "Med", low: "Low" };
const PRIORITY_BADGE: Record<Priority, string> = {
  high: "rounded-full bg-accent-soft px-2 py-0.5 text-accent-hover",
  med: "text-muted",
  low: "text-dim",
};
/** Open square outline: track red for high priority or overdue, ink otherwise. */
const openColor = (t: { priority: Priority; overdue?: boolean }) =>
  t.priority === "high" || t.overdue ? "var(--color-accent)" : "var(--color-ink)";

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
    <span className={`shrink-0 text-right text-[12.5px] font-bold ${priority === "high" ? "" : "w-11"} ${PRIORITY_BADGE[priority]}`}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

function CheckCircle({ done, size, color }: { done: boolean; size: number; color: string }) {
  return <Diamond size={size} done={done} color={done ? undefined : color} />;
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
          <CheckCircle done={done} size={22} color={openColor(task)} />
        </button>
        {title(`min-w-0 flex-1 truncate text-sm ${titleCls}`)}
        {task.dueShort && <span className={`text-[13px] font-semibold ${task.overdue ? "text-warn-ink" : "text-dim"}`}>{task.dueShort}</span>}
      </div>
    );
  }

  return (
    <div className={`flex min-h-[42px] items-center gap-3 ${border} ${selected ? "-mx-3 rounded-[9px] bg-active px-3" : ""}`}>
      <button
        onClick={toggle}
        disabled={pending}
        aria-label={`${done ? "Mark not done" : "Complete"}: ${task.title}`}
        aria-pressed={done}
        className="group/check -m-2 flex size-9 shrink-0 items-center justify-center"
      >
        <CheckCircle done={done} size={variant === "full" ? 20 : 22} color={openColor(task)} />
      </button>
      <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">
        {title(`truncate font-semibold ${titleCls}`)}
        {task.recurrence && (
          <span role="img" aria-label={describeRule(task.recurrence, null, fmt)} title={describeRule(task.recurrence, null, fmt)} className="shrink-0 text-dim">
            <IconRepeat size={12} />
          </span>
        )}
        {variant === "full" && task.goalTitle && (
          <span className="flex shrink-0 items-center gap-1 text-[12.5px] text-blue">
            <IconTarget size={12} />
            {task.goalTitle}
          </span>
        )}
        {task.subtasks && <span className="shrink-0 text-[12.5px] text-dim">{task.subtasks.done}/{task.subtasks.total}</span>}
      </span>
      {task.tags[0] && <span className="hidden shrink-0 text-[12.5px] text-dim min-[900px]:inline">#{task.tags[0]}</span>}
      <span className={`w-20 shrink-0 text-right text-[13px] font-semibold ${task.overdue ? "text-warn-ink" : "text-muted"}`}>{task.dueLabel}</span>
      <PriorityBadge priority={task.priority} />
    </div>
  );
}

/** Today's check-in button for a habit. */
export function HabitTodayToggle({ habit, variant }: { habit: HabitView; variant: "square" | "square-lg" | "circle" | "ring" }) {
  const [done, toggle, pending] = useToggle(habit.todayDone, (next) => setHabitToday(habit.id, next));
  const label = `${habit.name} today, ${done ? "done" : "not done"}`;

  const size = variant === "circle" || variant === "ring" ? 30 : variant === "square-lg" ? 26 : 24;
  const body = <Diamond round size={size} done={done} color={done ? undefined : "var(--color-edge-2)"} />;
  if (variant === "ring") {
    return (
      <button onClick={toggle} disabled={pending} aria-label={label} aria-pressed={done} className="-m-1.5 flex size-11 shrink-0 items-center justify-center">
        {body}
      </button>
    );
  }
  if (variant === "circle") {
    return (
      <button onClick={toggle} disabled={pending} aria-label={label} aria-pressed={done} className="flex min-w-0 flex-col items-center gap-1.5">
        <span className="flex size-11 items-center justify-center">{body}</span>
        <span className="w-full truncate text-center text-[11px] text-muted">{habit.shortName}</span>
      </button>
    );
  }
  return (
    <button onClick={toggle} disabled={pending} aria-label={label} aria-pressed={done} className="flex h-11 w-full items-center justify-center">
      {body}
    </button>
  );
}

/** Square check for one task (Today plan rows): ink outline, track red when high priority or overdue. */
export function TaskCheck({ task }: { task: TaskView }) {
  const toast = useToast();
  const [done, toggle, pending] = useToggle(task.done, async (next) => {
    await setTaskDone(task.id, next);
    if (next) toast({ message: `Completed “${task.title}”`, action: { label: "Undo", run: () => setTaskDone(task.id, false) } });
  });
  return (
    <button
      onClick={toggle}
      disabled={pending}
      aria-label={`${done ? "Mark not done" : "Complete"}: ${task.title}`}
      aria-pressed={done}
      className="-m-2.5 flex size-10 shrink-0 items-center justify-center"
    >
      <Diamond size={19} done={done} color={done ? undefined : openColor(task)} />
    </button>
  );
}
