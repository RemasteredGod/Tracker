"use client";

import Script from "next/script";
import { useActionState, useEffect, useRef, useState } from "react";
import { IconAlert, IconCheck } from "@/components/icons";
import { btn, field } from "@/components/ui";
import type { CaptchaConfig } from "@/lib/booking";
import { bookSlot, type BookState } from "./book-actions";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: { sitekey: string; theme?: string }) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}

const initial: BookState = { status: "idle", message: null };

function Turnstile({ siteKey, resetKey }: { siteKey: string; resetKey: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ready || !box.current || !window.turnstile) return;
    const id = window.turnstile.render(box.current, { sitekey: siteKey, theme: "auto" });
    widget.current = id;
    return () => window.turnstile?.remove(id);
  }, [ready, siteKey]);

  // A Turnstile token works once; get a new one after every attempt.
  useEffect(() => {
    if (widget.current) window.turnstile?.reset(widget.current);
  }, [resetKey]);

  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setReady(true)} />
      <div ref={box} className="min-h-[65px]" />
    </>
  );
}

export function BookingForm({
  date,
  dayLabel,
  slots,
  captcha: initialCaptcha,
}: {
  date: string;
  dayLabel: string;
  slots: { start: number; label: string }[];
  captcha: CaptchaConfig;
}) {
  const [state, action, pending] = useActionState(bookSlot, initial);
  const [picked, setPicked] = useState<number | null>(null);
  const captcha = state.captcha ?? initialCaptcha;

  if (state.status === "booked") {
    return (
      <div role="status" className="flex items-start gap-2.5 rounded-xl border border-accent/40 bg-accent/8 px-4 py-3.5 text-[13px]">
        <IconCheck size={16} className="mt-px shrink-0 text-accent" />
        <span>{state.message}</span>
      </div>
    );
  }

  if (!slots.length) {
    return <p className="rounded-xl border border-edge bg-card px-4 py-6 text-center text-[13px] text-dim">No free slots on {dayLabel}. Try another day.</p>;
  }

  const pickedLabel = slots.find((s) => s.start === picked)?.label;

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl border border-edge bg-card p-4">
      <input type="hidden" name="date" value={date} />
      {/* A hidden input, not radios: React resets the form after each attempt, which would uncheck a radio. */}
      {picked !== null && <input type="hidden" name="start" value={picked} />}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-medium text-muted">Free 30-minute slots · {dayLabel}</legend>
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {slots.map((s) => (
            <button
              key={s.start}
              type="button"
              aria-pressed={picked === s.start}
              onClick={() => setPicked(s.start)}
              className={`flex h-9 items-center justify-center rounded-lg border font-mono text-xs tabular-nums focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
                picked === s.start ? "border-accent bg-accent text-accent-ink" : "border-edge-2 text-ink hover:border-accent"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      {picked !== null && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">Your name</span>
              <input name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={state.values?.name} className={field} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">Email</span>
              <input name="email" type="email" required maxLength={120} autoComplete="email" defaultValue={state.values?.email} className={field} />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-muted">What's it about? <span className="font-normal text-dim">(optional)</span></span>
            <textarea name="note" maxLength={500} rows={3} defaultValue={state.values?.note} className={`${field} h-auto py-2`} />
          </label>

          {/* Honeypot: hidden from people, often filled by bots. */}
          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>Website<input name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
          </div>

          {captcha.kind === "turnstile" ? (
            <Turnstile siteKey={captcha.siteKey} resetKey={state} />
          ) : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-muted">Captcha: what is <span className="font-mono text-ink">{captcha.question}</span>?</span>
              <input type="hidden" name="captcha_token" value={captcha.token} />
              <input key={captcha.token} name="captcha_answer" inputMode="numeric" pattern="[0-9]*" required autoComplete="off" className={`${field} max-w-40 font-mono`} />
            </label>
          )}
        </>
      )}

      {state.status === "error" && state.message && (
        <div role="alert" className="flex items-start gap-2.5 rounded-[10px] border border-warn/30 bg-warn/8 px-3.5 py-3 text-[13px] text-warn-ink">
          <IconAlert className="mt-px shrink-0" />
          <span>{state.message}</span>
        </div>
      )}

      <button type="submit" disabled={pending || picked === null} className={`${btn.primary} self-start`}>
        {pending ? "Booking…" : pickedLabel ? `Book ${pickedLabel}` : "Pick a slot"}
      </button>
      <p className="text-[11px] text-dim">Your IP address is recorded with the booking to prevent misuse.</p>
    </form>
  );
}
