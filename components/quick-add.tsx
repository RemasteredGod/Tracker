"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { quickAddTask, type QuickAddResult } from "@/app/actions";
import { IconCalendar, IconClock, IconClose, IconPlus, IconRepeat } from "@/components/icons";
import { parseQuickAdd } from "@/lib/quickadd";
import { useFormat } from "./format-context";
import { describeRule } from "@/lib/recurrence";
import { clientToday, friendlyDate, friendlyTime, WhenPicker, type When } from "./when-picker";

const PLACEHOLDER = "Quick add — “Gym tomorrow 7am every mon and wed #health”";

/**
 * Shared composer state. The text is parsed live ("tomorrow 7am", "every
 * weekday", "#tag", "!high"); anything picked in the date panel overrides
 * what was typed. Submitting without a date opens the panel and asks once.
 */
function useComposer(initial: Partial<When> = {}, onDone?: (res: QuickAddResult) => void) {
  const [text, setText] = useState("");
  const [over, setOver] = useState<Partial<When>>({});
  const [panel, setPanel] = useState(false);
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<QuickAddResult | null>(null);
  const [pending, startTransition] = useTransition();
  const today = useMemo(() => (typeof window === "undefined" ? "" : clientToday()), []);
  const fmt = useFormat();

  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 4000);
    return () => clearTimeout(t);
  }, [result]);

  const parsed = text.trim() && today ? parseQuickAdd(text, today, fmt.order) : null;
  const pick = <K extends keyof When>(k: K, p: When[K] | null | undefined): When[K] | null =>
    k in over ? (over[k] as When[K]) : (p ?? (initial[k] as When[K] | undefined) ?? null);
  const when: When = {
    date: pick("date", parsed?.due_date),
    time: pick("time", parsed?.due_time),
    rule: pick("rule", parsed?.recurrence),
  };
  const detected = {
    date: !("date" in over) && !!parsed?.due_date,
    time: !("time" in over) && !!parsed?.due_time,
    rule: !("rule" in over) && !!parsed?.recurrence,
  };

  const reset = () => {
    setText("");
    setOver({});
    setPanel(false);
    setAsking(false);
  };

  const submit = (force = false) => {
    if (!text.trim() || pending) return;
    if (!when.date && !asking && !force) {
      // No date typed or picked: ask once, with the calendar open.
      setAsking(true);
      setPanel(true);
      return;
    }
    startTransition(async () => {
      try {
        const res = await quickAddTask(text, { due_date: when.date, due_time: when.time, recurrence: when.rule });
        setResult(res);
        if (res.ok) {
          reset();
          onDone?.(res);
        }
      } catch {
        setResult({ ok: false, error: "Couldn't save the task. Try again." });
      }
    });
  };

  return {
    text, setText, when, detected, parsed, today, fmt, panel, setPanel, asking, setAsking, pending, result, submit, reset,
    setWhen: (v: When) => setOver(v),
  };
}

type Composer = ReturnType<typeof useComposer>;

function Feedback({ result }: { result: QuickAddResult | null }) {
  if (!result) return null;
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {result.ok ? (
        <span className="text-muted">
          Added <span className="text-ink">{result.title}</span> <span className="font-mono text-dim">· {result.when}</span>
        </span>
      ) : (
        <span className="text-warn-ink">{result.error}</span>
      )}
    </p>
  );
}

/** What will be saved: date, time, repeat (click to edit), then tags and priority. */
function Chips({ c, compact = false }: { c: Composer; compact?: boolean }) {
  const { when, detected, parsed, today, fmt } = c;
  const base = `inline-flex items-center gap-1 rounded-full font-medium ${compact ? "h-6 px-2 text-[11px]" : "h-8 px-3 text-xs"}`;
  const tone = (auto: boolean, set: boolean) =>
    auto ? "bg-accent-soft text-accent" : set ? "bg-raised text-ink" : "border border-dashed border-edge-2 text-dim hover:text-ink";
  const open = () => c.setPanel(true);

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <button type="button" onClick={open} className={`${base} ${tone(detected.date, !!when.date)}`} title={detected.date ? "Found in your text" : undefined}>
        <IconCalendar size={compact ? 11 : 13} />
        {when.date && today ? friendlyDate(when.date, today, fmt) : "Add date"}
      </button>
      {when.time && (
        <button type="button" onClick={open} className={`${base} ${tone(detected.time, true)}`}>
          <IconClock size={compact ? 11 : 13} /> {friendlyTime(when.time, fmt)}
        </button>
      )}
      {when.rule && (
        <button type="button" onClick={open} className={`${base} ${tone(detected.rule, true)}`}>
          <IconRepeat size={compact ? 11 : 13} /> {describeRule(when.rule, when.date, fmt)}
        </button>
      )}
      {parsed?.tags.map((t) => (
        <span key={t} className={`${base} bg-raised text-muted`}>#{t}</span>
      ))}
      {parsed && parsed.priority !== "med" && (
        <span className={`${base} ${parsed.priority === "high" ? "bg-warn/15 text-warn-ink" : "bg-raised text-dim"}`}>
          {parsed.priority === "high" ? "High" : "Low"}
        </span>
      )}
    </div>
  );
}

/** Date / time / repeat panel, with the "when is it due?" prompt when needed. */
function Panel({ c, onClose }: { c: Composer; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      {c.asking && (
        <div className="rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-[13px]">
          <p className="font-medium text-ink">When is “{c.parsed?.title || c.text.trim()}” due?</p>
          <p className="text-xs text-muted">Pick a day, or add it without a date.</p>
        </div>
      )}
      {c.today && <WhenPicker value={c.when} onChange={c.setWhen} today={c.today} />}
      <div className="flex items-center justify-end gap-2 border-t border-rule pt-3">
        {c.asking && !c.when.date && (
          <button type="button" onClick={() => c.submit(true)} className="mr-auto h-9 rounded-lg px-3 text-[13px] font-medium text-muted hover:bg-raised hover:text-ink">
            Add without date
          </button>
        )}
        {!c.asking && (
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-edge px-4 text-[13px] font-medium hover:bg-raised">
            Done
          </button>
        )}
        {c.text.trim() && (
          <button type="button" disabled={(c.asking && !c.when.date) || c.pending} onClick={() => c.submit(true)} className="h-9 rounded-lg bg-accent px-4 text-[13px] font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-50">
            {c.pending ? "Adding…" : "Add task"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Inline quick-add field for desktop headers. Press N anywhere to focus it. */
export function QuickAddInline({ className = "" }: { className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const c = useComposer();
  const { setPanel, setAsking } = c;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const input = inputRef.current;
      if (!input || input.offsetParent === null) return; // only the visible layout's field
      e.preventDefault();
      input.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close the panel on outside click or Escape.
  useEffect(() => {
    if (!c.panel) return;
    const close = () => { setPanel(false); setAsking(false); };
    const onDown = (e: MouseEvent) => !wrapRef.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [c.panel, setPanel, setAsking]);

  return (
    <div ref={wrapRef} className={`relative flex flex-col gap-1.5 ${className}`}>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          c.submit(c.asking); // second Enter while asking adds without a date
        }}
      >
        <label className="flex h-[38px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-edge-2 bg-card px-2.5 text-dim focus-within:border-accent">
          <IconPlus size={15} />
          <input
            ref={inputRef}
            value={c.text}
            onChange={(e) => c.setText(e.target.value)}
            aria-label="Quick add a task"
            placeholder={PLACEHOLDER}
            disabled={c.pending}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-dim"
          />
          <button
            type="button"
            onClick={() => c.setPanel(!c.panel)}
            aria-label="Pick date, time and repeat"
            aria-expanded={c.panel}
            className={`flex size-7 items-center justify-center rounded-md hover:bg-raised hover:text-ink ${c.panel ? "text-accent" : ""}`}
          >
            <IconCalendar size={15} />
          </button>
          <kbd className="rounded border border-ghost-3 px-1.5 py-px font-mono text-[11px] text-dim">N</kbd>
        </label>
        <button
          type="submit"
          disabled={c.pending || !c.text.trim()}
          className="h-[38px] rounded-lg bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
        >
          {c.pending ? "Adding…" : "Add"}
        </button>
      </form>
      <div className="min-h-4">
        {c.text.trim() ? <Chips c={c} compact /> : <Feedback result={c.result} />}
      </div>
      {c.asking && !c.panel && <p className="text-xs text-dim">Press Enter again to add without a date.</p>}
      {c.panel && (
        <div className="absolute top-[46px] left-0 z-40 max-h-[calc(100dvh-120px)] w-[min(380px,calc(100vw-32px))] overflow-y-auto rounded-xl border border-edge bg-panel p-4 shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
          <Panel c={c} onClose={() => c.setPanel(false)} />
        </div>
      )}
    </div>
  );
}

/** The quick-add sheet: bottom sheet on phones, centred card on larger screens. */
export function QuickAddSheet({
  onClose, initial, title = "Add task", onAdded,
}: { onClose: () => void; initial?: Partial<When>; title?: string; onAdded?: (r: QuickAddResult) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const c = useComposer(initial, (res) => {
    onAdded?.(res);
    onClose();
  });

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);


  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-start sm:pt-[8vh]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          c.submit(c.asking);
        }}
        className="animate-sheet flex max-h-[92dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-[20px] border border-edge bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:rounded-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-raised">
            <IconClose size={18} />
          </button>
        </div>
        <input
          ref={inputRef}
          value={c.text}
          onChange={(e) => c.setText(e.target.value)}
          aria-label="Task"
          placeholder="Gym tomorrow 7am #health"
          enterKeyHint="done"
          disabled={c.pending}
          className="h-12 rounded-[10px] border border-edge-2 bg-card px-3 text-base text-ink outline-none placeholder:text-dim focus:border-accent"
        />
        <Chips c={c} />
        {!c.panel && !c.text.trim() && (
          <p className="text-xs text-dim">
            Try <span className="font-mono text-muted">fri 6pm</span>, <span className="font-mono text-muted">every weekday</span>,{" "}
            <span className="font-mono text-muted">every other day</span>, <span className="font-mono text-muted">#tag</span>,{" "}
            <span className="font-mono text-muted">!high</span>
          </p>
        )}
        {c.panel ? (
          <div className="rounded-xl border border-edge bg-card/60 p-3">
            <Panel c={c} onClose={() => c.setPanel(false)} />
          </div>
        ) : (
          <button type="button" onClick={() => c.setPanel(true)} className="flex h-10 items-center gap-2 self-start rounded-lg px-1 text-[13px] font-medium text-muted hover:text-ink">
            <IconCalendar size={15} /> Date, time &amp; repeat
          </button>
        )}
        <Feedback result={c.result?.ok ? null : c.result} />
        {!c.asking && !c.panel && (
          <button
            type="submit"
            disabled={c.pending || !c.text.trim()}
            className="h-12 shrink-0 rounded-[10px] bg-accent font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
          >
            {c.pending ? "Adding…" : "Add task"}
          </button>
        )}
      </form>
    </div>
  );
}

/** Button (tablet top bar) or floating button (phone) that opens the quick-add sheet. */
export function QuickAddButton({ variant }: { variant: "bar" | "fab" | "side" | "rail" | "tab" }) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<QuickAddResult | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (variant !== "side" && variant !== "rail" && variant !== "tab") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant]);

  return (
    <>
      {variant === "side" ? (
        <button onClick={() => setOpen(true)} className="flex h-11 w-full items-center gap-2.5 rounded-xl bg-accent px-3.5 font-semibold text-accent-ink hover:bg-accent-hover">
          <IconPlus size={18} strokeWidth={2.4} /> New task
          <kbd className="ml-auto rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] text-accent-hover">N</kbd>
        </button>
      ) : variant === "rail" ? (
        <button onClick={() => setOpen(true)} aria-label="New task" title="New task (N)" className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-ink hover:bg-accent-hover">
          <IconPlus size={20} strokeWidth={2.4} />
        </button>
      ) : variant === "tab" ? (
        <button onClick={() => setOpen(true)} aria-label="New task" className="mx-auto -mt-1 flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-[0_6px_18px_rgba(0,0,0,0.5)]">
          <IconPlus size={22} strokeWidth={2.4} />
        </button>
      ) : variant === "bar" ? (
        <button
          onClick={() => setOpen(true)}
          className="flex h-10 items-center gap-1.5 rounded-[10px] bg-accent pr-4 pl-3 font-semibold text-accent-ink hover:bg-accent-hover"
        >
          <IconPlus size={16} strokeWidth={2.4} /> New task
        </button>
      ) : (
        <button
          onClick={() => setOpen(true)}
          aria-label="Quick add"
          className="fixed right-5 bottom-[calc(92px+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
        >
          <IconPlus size={24} strokeWidth={2.4} />
        </button>
      )}

      {!open && toast && (
        <div className="fixed inset-x-4 bottom-[calc(160px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-xl border border-edge bg-card px-4 py-3 shadow-xl sm:bottom-6">
          <Feedback result={toast} />
        </div>
      )}

      {open && <QuickAddSheet title="Quick add" onClose={() => setOpen(false)} onAdded={setToast} />}
    </>
  );
}
