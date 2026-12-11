"use client";

import { useTransition } from "react";
import { setTimeZone } from "@/app/actions";

/** A customer's own time zone. Saved to the account, so it follows them to every device. */
export function TimeZonePicker({ current, zones }: { current: string; zones: string[] }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Timezone"
      defaultValue={current}
      disabled={pending}
      onChange={(e) => {
        const tz = e.currentTarget.value;
        start(() => setTimeZone(tz));
      }}
      className="h-10 max-w-[240px] rounded-[9px] border border-edge-2 bg-card px-2.5 text-ink"
    >
      {!zones.includes(current) && <option value={current}>{current}</option>}
      {zones.map((z) => (
        <option key={z} value={z}>{z.replace(/_/g, " ")}</option>
      ))}
    </select>
  );
}
