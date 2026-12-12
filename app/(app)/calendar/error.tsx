"use client";

import Link from "next/link";

/** The calendar screen failed to draw: keep the rest of the app usable and offer a retry. */
export default function CalendarError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-3 px-6 py-24 text-sm">
      <h1 className="text-lg font-semibold">The calendar couldn’t load</h1>
      <p className="text-muted">Your tasks are safe. A connected calendar may be having trouble; you can reconnect or remove it in Settings.</p>
      <div className="flex gap-2">
        <button onClick={reset} className="h-10 w-fit rounded-lg bg-accent px-4 font-semibold text-accent-ink">Try again</button>
        <Link href="/settings#set-calendars" className="inline-flex h-10 items-center rounded-lg border border-edge-2 px-4 font-semibold">Settings</Link>
      </div>
    </div>
  );
}
