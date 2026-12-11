"use client";

import { useActionState, useEffect, useState } from "react";
import { IconAlert } from "@/components/icons";
import { signIn, signUp, type FormState } from "@/app/account/actions";
import { inputClass, primaryButtonClass } from "./shell";

const initial: FormState = { error: null };

export function AuthForm({ mode, next }: { mode: "signup" | "signin"; next?: string }) {
  const [state, action, pending] = useActionState(mode === "signup" ? signUp : signIn, initial);
  const signup = mode === "signup";
  // The browser's time zone, so "today" and reminders follow the customer's clock.
  const [tz, setTz] = useState("");
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""), []);

  return (
    <form action={action} className="flex flex-col gap-4">
      {signup && <input type="hidden" name="tz" value={tz} />}
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-[10px] bg-accent-soft px-3.5 py-3 text-[14px] text-warn-ink">
          <IconAlert className="mt-px shrink-0" />
          <span>{state.error}</span>
        </div>
      )}
      {signup && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="acct-name" className="font-semibold">Name <span className="font-normal text-muted">(optional)</span></label>
          <input id="acct-name" name="name" defaultValue={state.name} autoComplete="name" maxLength={80} className={inputClass} />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="acct-email" className="font-semibold">Email</label>
        <input
          id="acct-email"
          name="email"
          type="email"
          defaultValue={state.email}
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus={!signup}
          className={inputClass}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="acct-password" className="font-semibold">Password</label>
        <input
          id="acct-password"
          name="password"
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          minLength={signup ? 8 : undefined}
          maxLength={200}
          required
          className={inputClass}
        />
        {signup && <p className="text-[13px] text-muted">At least 8 characters.</p>}
      </div>
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? (signup ? "Creating account…" : "Signing in…") : signup ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
