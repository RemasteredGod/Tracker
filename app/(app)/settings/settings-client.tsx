"use client";

import { useOptimistic, useTransition } from "react";
import { setLayoutMode } from "@/app/actions";
import { refreshCalendar, removeTag, setFormat, setTheme } from "@/app/growth-actions";
import { IconClose } from "@/components/icons";

function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => Promise<void> }) {
  const [current, setCurrent] = useOptimistic(value);
  const [, startTransition] = useTransition();
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit flex-wrap rounded-lg border border-edge bg-panel p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={current === o.value}
          onClick={() =>
            startTransition(async () => {
              setCurrent(o.value);
              await onChange(o.value);
            })
          }
          className={`flex min-h-9 flex-col items-start justify-center rounded-md px-3.5 py-1 text-left ${current === o.value ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
        >
          <span className="font-medium">{o.label}</span>
          {o.hint && <span className="text-[11px] text-dim">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function ThemePicker({ current }: { current: "dark" | "light" | "system" }) {
  return (
    <Segmented
      label="Theme"
      value={current}
      onChange={async (v) => {
        // Apply instantly, then persist.
        document.documentElement.dataset.theme = v;
        await setTheme(v);
      }}
      options={[
        { value: "dark", label: "Dark" },
        { value: "light", label: "Light" },
        { value: "system", label: "System" },
      ]}
    />
  );
}

export function LayoutPicker({ current }: { current: "auto" | "vertical" | "horizontal" }) {
  return (
    <Segmented
      label="Layout"
      value={current}
      onChange={(v) => setLayoutMode(v)}
      options={[
        { value: "auto", label: "Auto", hint: "Follows screen" },
        { value: "vertical", label: "Vertical", hint: "Stacked, icon rail" },
        { value: "horizontal", label: "Horizontal", hint: "Sidebar, grid" },
      ]}
    />
  );
}

export function CalendarRefresh() {
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => startTransition(() => refreshCalendar())}
      className="inline-flex h-9 items-center rounded-lg border border-edge bg-card px-3.5 font-medium hover:bg-raised disabled:opacity-60"
    >
      {pending ? "Refreshing…" : "Refresh"}
    </button>
  );
}

export function TagChip({ tag, count }: { tag: string; count: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <span className={`inline-flex h-8 items-center gap-1 rounded-md bg-raised pr-1 pl-2.5 font-mono text-xs ${pending ? "opacity-50" : ""}`}>
      #{tag}
      <span className="text-dim">{count}</span>
      <button
        disabled={pending}
        onClick={() => confirm(`Remove #${tag} from ${count} task${count === 1 ? "" : "s"}?`) && startTransition(() => removeTag(tag))}
        aria-label={`Remove ${tag} tag`}
        className="flex size-6 items-center justify-center rounded text-dim hover:text-warn"
      >
        <IconClose size={12} />
      </button>
    </span>
  );
}

export function DateOrderPicker({ order, clock }: { order: "dmy" | "mdy"; clock: "24" | "12" }) {
  return (
    <Segmented
      label="Date order"
      value={order}
      onChange={(v) => setFormat(v, clock)}
      options={[
        { value: "dmy", label: "4 Dec", hint: "Day / month · 12/1 = 12 Jan" },
        { value: "mdy", label: "Dec 4", hint: "Month / day · 12/1 = Dec 1" },
      ]}
    />
  );
}

export function ClockPicker({ order, clock }: { order: "dmy" | "mdy"; clock: "24" | "12" }) {
  return (
    <Segmented
      label="Time format"
      value={clock}
      onChange={(v) => setFormat(order, v)}
      options={[
        { value: "24", label: "18:30", hint: "24-hour" },
        { value: "12", label: "6:30 pm", hint: "12-hour" },
      ]}
    />
  );
}
