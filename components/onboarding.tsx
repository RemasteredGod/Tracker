"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Diamond } from "@/components/diamond";
import { QuickAddInline } from "@/components/quick-add";

const KEY = "tracker-onboarded";
const REPLAY = "tracker-replay-intro";

/** Replay button for Settings: clears the flag and reopens the intro. */
export function ReplayIntro() {
  return (
    <button
      type="button"
      onClick={() => {
        try {
          localStorage.removeItem(KEY);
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
  { title: "Welcome to Tracker", body: "One place for today's plan, your tasks, habits and goals. This takes a minute." },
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
