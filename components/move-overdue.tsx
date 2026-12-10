"use client";

import { useTransition } from "react";
import { moveOverdueToToday, restoreDue } from "@/app/task-actions";
import { useToast } from "@/components/toast";

/** "Move all to today" for the Overdue group, with undo. */
export function MoveOverdueButton({ className = "" }: { className?: string }) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const moved = await moveOverdueToToday();
            toast({
              message: `Moved ${moved.length} ${moved.length === 1 ? "task" : "tasks"} to today`,
              action: moved.length ? { label: "Undo", run: () => restoreDue(moved) } : undefined,
            });
          } catch {
            toast({ message: "Couldn’t move tasks. Try again.", tone: "error" });
          }
        })
      }
      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-normal normal-case text-warn-ink hover:bg-accent-soft disabled:opacity-50 ${className}`}
    >
      {pending ? "Moving…" : "Move all to today"}
    </button>
  );
}
