"use client";

import { useState, useTransition } from "react";
import { saveJournal, saveWeeklyReview } from "@/app/growth-actions";
import { IconFlame } from "@/components/icons";
import { btn, field } from "@/components/ui";

export function ReviewForm({ initial, summary }: { initial: string; summary: Record<string, unknown> }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          await saveWeeklyReview(text, summary);
          setSaved(true);
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="font-semibold">Reflection</span>
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setSaved(false); }}
          rows={6}
          placeholder="What worked this week? What will you change next week?"
          className="resize-y rounded-[9px] border border-edge-2 bg-raised px-3 py-2.5 leading-[1.45] text-ink outline-none placeholder:text-dim focus:border-blue"
        />
      </label>
      <div className="flex items-center gap-2">
        <button disabled={pending} className={btn.primary}>{pending ? "Saving…" : "Save review"}</button>
        {saved && <span className="text-xs text-dim">Saved</span>}
      </div>
    </form>
  );
}

export function JournalForm({ initial, streak }: { initial: { went_well: string; improve: string; notes: string }; streak: number }) {
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => { setV((s) => ({ ...s, [k]: e.target.value })); setSaved(false); };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          await saveJournal(v);
          setSaved(true);
        });
      }}
    >
      {([
        ["went_well", "Went well", "One thing"],
        ["improve", "To improve", "One thing"],
        ["notes", "Lesson", "What you’d tell yourself"],
      ] as const).map(([k, label, ph]) => (
        <label key={k} className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">{label}</span>
          <input value={v[k]} onChange={set(k)} placeholder={ph} className={field} />
        </label>
      ))}
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btn.primary}>{pending ? "Saving…" : "Save entry"}</button>
        {saved && <span className="text-xs text-dim">Saved</span>}
        {streak > 0 && (
          <span className="ml-auto flex items-center gap-1 text-xs text-muted">
            <IconFlame size={12} className="text-accent" /> <b className="text-accent-hover">{streak}-day</b> journaling streak
          </span>
        )}
      </div>
    </form>
  );
}
