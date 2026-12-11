"use client";

import { useActionState } from "react";
import { IconAlert } from "@/components/icons";
import { requestPasswordReset, resetPassword, type FormState } from "@/app/account/actions";
import { inputClass, primaryButtonClass } from "./shell";

const initial: FormState = { error: null };

function Alert({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-[10px] bg-accent-soft px-3.5 py-3 text-[14px] text-warn-ink">
      <IconAlert className="mt-px shrink-0" />
      <span>{text}</span>
    </div>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert text={state.error} />}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="forgot-email" className="font-semibold">Email</label>
        <input id="forgot-email" name="email" type="email" defaultValue={state.email} autoComplete="email" autoCapitalize="none" spellCheck={false} required autoFocus className={inputClass} />
      </div>
      <button type="submit" disabled={pending} className={primaryButtonClass}>{pending ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <Alert text={state.error} />}
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reset-password" className="font-semibold">New password</label>
        <input id="reset-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={200} required autoFocus className={inputClass} />
        <p className="text-[13px] text-muted">At least 8 characters.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reset-confirm" className="font-semibold">Type it again</label>
        <input id="reset-confirm" name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={200} required className={inputClass} />
      </div>
      <button type="submit" disabled={pending} className={primaryButtonClass}>{pending ? "Saving…" : "Save new password"}</button>
    </form>
  );
}
