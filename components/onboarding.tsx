"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Diamond } from "@/components/diamond";
import { QuickAddInline } from "@/components/quick-add";

const KEY = "tracker-onboarded";
const REPLAY = "tracker-replay-intro";
const SPOT = "tracker-spotlight-seen";
const DONE = "tracker-onboarded-done";

/** Replay button for Settings: clears the flag and reopens the intro. */
export function ReplayIntro() {
  return (
    <button
      type="button"
      onClick={() => {
        try {
          localStorage.removeItem(KEY);
          localStorage.removeItem(SPOT);
        } catch {}
        window.dispatchEvent(new Event(REPLAY));
      }}
      className="h-9 rounded-xl border border-edge-2 px-3.5 font-semibold text-ink hover:bg-raised"
    >
      Replay the intro
    </button>
  );
}

const STEPS = [
  { title: "Welcome to Yearlong", body: "One place for today's plan, your tasks, habits and goals. This takes a minute." },
  { title: "Add your first task", body: "Type it the way you say it. Quick add reads dates, times, tags and priority." },
  { title: "Tick habits with one tap", body: "Each habit is a diamond. Fill it today and the week reads as a woven streak." },
] as const;

/** First-run intro. Local to this browser: nothing is stored on the server. */
export function Onboarding() {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    const check = () => {
      try {
        setStep(localStorage.getItem(KEY) ? null : 0);
      } catch {
        setStep(null);
      }
    };
    check();
    window.addEventListener(REPLAY, check);
    return () => window.removeEventListener(REPLAY, check);
  }, []);

  if (step === null) return null;
  const finish = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    setStep(null);
    window.dispatchEvent(new Event(DONE));
  };
  const s = STEPS[step];

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label="Introduction">
      <div className="animate-sheet flex w-full max-w-[460px] flex-col gap-5 rounded-t-[20px] bg-card p-6 sm:rounded-[20px]">
        <div className="flex items-center justify-between">
          <span className="flex items-center" role="img" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((_, i) => <Diamond key={i} size={18} done={i <= step} color={i <= step ? undefined : "var(--color-ghost)"} />)}
          </span>
          <button type="button" onClick={finish} className="h-11 px-2 text-[14px] font-semibold text-muted hover:text-ink">Skip</button>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-[28px] leading-[1.1] font-bold" style={{ fontStretch: "112%" }}>{s.title}</h2>
          <p className="text-[15px] text-muted">{s.body}</p>
        </div>
        {step === 1 && <QuickAddInline />}
        {step === 2 && (
          <Link href="/tracker" onClick={finish} className="text-[14px] font-semibold text-accent hover:text-accent-hover">Open Habits</Link>
        )}
        <div className="flex gap-2">
          {step > 0 && (
            <button type="button" onClick={() => setStep(step - 1)} className="h-12 flex-1 rounded-[14px] border border-edge-2 font-bold hover:bg-raised">Back</button>
          )}
          <button
            type="button"
            onClick={() => (step === STEPS.length - 1 ? finish() : setStep(step + 1))}
            className="h-12 flex-1 rounded-[14px] bg-accent font-bold text-accent-ink hover:bg-accent-hover"
          >
            {step === STEPS.length - 1 ? "Start" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Today first run: dims the page and rings the habits block in turmeric.
 * Shows once after the intro, on the Today page only (needs a [data-spotlight="habits"] element).
 */
export function TodaySpotlight() {
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  useEffect(() => {
    const measure = () => {
      try {
        if (!localStorage.getItem(KEY) || localStorage.getItem(SPOT)) return setRect(null);
      } catch {
        return setRect(null);
      }
      const el = [...document.querySelectorAll<HTMLElement>('[data-spotlight="habits"]')].find((e) => e.getBoundingClientRect().width > 0);
      if (!el) return setRect(null);
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      setRect({ top: r.top - 8, left: r.left - 8, width: r.width + 16, height: r.height + 16 });
    };
    const t = setTimeout(measure, 300);
    window.addEventListener(DONE, measure);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener(DONE, measure);
      window.removeEventListener("resize", measure);
    };
  }, []);

  if (!rect) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(SPOT, "1");
    } catch {}
    setRect(null);
  };
  const below = rect.top + rect.height + 150 < window.innerHeight;
  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-label="Habits tip">
      <div
        aria-hidden
        className="pointer-events-none fixed rounded-2xl outline-2 outline-done"
        style={{ ...rect, boxShadow: "0 0 0 9999px rgba(14,16,32,0.74)" }}
      />
      <div
        className="fixed flex w-[min(320px,calc(100vw-32px))] flex-col gap-2 rounded-2xl bg-card p-4"
        style={{ left: Math.max(16, Math.min(rect.left, window.innerWidth - 336)), top: below ? rect.top + rect.height + 12 : Math.max(16, rect.top - 140) }}
      >
        <h2 className="text-[17px] font-bold">Tick habits here</h2>
        <p className="text-[14px] text-muted">One tap fills today&apos;s diamond. Your streak grows from it.</p>
        <button type="button" onClick={dismiss} className="mt-1 h-11 self-start rounded-xl bg-accent px-5 font-bold text-accent-ink hover:bg-accent-hover">Got it</button>
      </div>
    </div>
  );
}
