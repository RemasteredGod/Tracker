"use client";

import { useActionState, useRef } from "react";
import { addCalendarLink, type AddLinkState } from "@/app/calendar-connect-actions";
import { btn, field } from "@/components/ui";

/** "Add calendar link": Apple iCloud, Proton, Fastmail and any other calendar that gives a subscription (.ics / webcal) link. */
export function AddCalendarLink() {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: AddLinkState, data: FormData) => {
    const next = await addCalendarLink(prev, data);
    if (next.ok) form.current?.reset();
    return next;
  }, {});

  return (
    <form ref={form} action={action} className="flex flex-col gap-2">
      <label htmlFor="cal-link" className="font-semibold">Add calendar link</label>
      <p className="text-[13px] text-dim">
        Any other calendar (Apple iCloud, Proton, Fastmail…): paste its public or secret subscription link, starting with https:// or webcal://.
      </p>
      <div className="flex flex-wrap gap-2">
        <input id="cal-link" name="link" required maxLength={2048} inputMode="url" autoComplete="off" spellCheck={false}
          placeholder="webcal://…" className={`${field} min-w-0 flex-[2_1_260px]`} />
        <input name="label" maxLength={120} aria-label="Name (optional)" placeholder="Name (optional)" className={`${field} min-w-0 flex-[1_1_140px]`} />
        <button type="submit" disabled={pending} className={btn.primary}>{pending ? "Adding…" : "Add"}</button>
      </div>
      {state.error && <p role="alert" className="text-[13px] text-warn-ink">{state.error}</p>}
      {state.ok && <p role="status" className="text-[13px] text-dim">Calendar added.</p>}
    </form>
  );
}
