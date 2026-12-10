"use client";

import { useOptimistic, useTransition } from "react";
import { setLayoutMode } from "@/app/actions";
import { refreshCalendar, removeTag, setFormat, setTheme } from "@/app/growth-actions";
import { IconClose } from "@/components/icons";
import { btn } from "@/components/ui";

/** Segmented control: a sunken track with the chosen option raised as a white pill. */
function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => Promise<void> }) {
  const [current, setCurrent] = useOptimistic(value);
  const [, startTransition] = useTransition();
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit max-w-full flex-wrap rounded-[10px] bg-active p-[3px]">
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
          className={`flex min-h-8 flex-col items-start justify-center rounded-lg px-3.5 py-1.5 text-left leading-tight ${
            current === o.value ? "bg-card font-bold text-ink shadow-[0_1px_2px_rgba(20,20,20,.12)]" : "font-semibold text-muted hover:text-ink"
          }`}
        >
          <span>{o.label}</span>
          {o.hint && <span className="text-[11px] font-medium text-dim">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function ThemePicker({ current }: { current: "light" | "dark" | "system" }) {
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
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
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
        { value: "auto", label: "Auto" },
        { value: "vertical", label: "Vertical" },
        { value: "horizontal", label: "Horizontal" },
      ]}
    />
  );
}

export function CalendarRefresh() {
  const [pending, startTransition] = useTransition();
  return (
    <button disabled={pending} onClick={() => startTransition(() => refreshCalendar())} className={btn.secondary}>
      {pending ? "Refreshing…" : "Refresh"}
    </button>
  );
}

/** One row of the Tags card: name, task count, remove. */
export function TagChip({ tag, count }: { tag: string; count: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <li className={`flex items-center justify-between gap-3 border-t border-rule py-1.5 pr-2.5 pl-5 ${pending ? "opacity-50" : ""}`}>
      <span className="min-w-0 truncate font-semibold">#{tag}</span>
      <span className="flex shrink-0 items-center gap-1">
        <span className="text-dim tabular-nums">{count}</span>
        <button
          disabled={pending}
          onClick={() => confirm(`Remove #${tag} from ${count} task${count === 1 ? "" : "s"}?`) && startTransition(() => removeTag(tag))}
          aria-label={`Remove ${tag} tag`}
          className="flex size-7 items-center justify-center rounded-md text-dim hover:bg-accent-soft hover:text-warn-ink"
        >
          <IconClose size={12} />
        </button>
      </span>
    </li>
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
