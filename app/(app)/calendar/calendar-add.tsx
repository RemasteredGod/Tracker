"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { QuickAddSheet } from "@/components/quick-add";

/** "Add task" sheet opened from a calendar day or time slot (?add=YYYY-MM-DD&at=HH:MM). */
export function CalendarAddSheet({ date, time, closeHref }: { date: string; time: string | null; closeHref: string }) {
  const router = useRouter();
  const close = useCallback(() => router.replace(closeHref, { scroll: false }), [router, closeHref]);
  return <QuickAddSheet title="Add task" initial={{ date, time }} onClose={close} />;
}
