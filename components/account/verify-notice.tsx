"use client";

import { useActionState } from "react";
import { resendVerification, type NoticeState } from "@/app/account/actions";

/** Shown on /account until the email is confirmed. Paying doesn't wait for it. */
export function VerifyNotice({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendVerification, { error: null } as NoticeState);
  return (
    <div className="mt-5 rounded-[10px] bg-accent-soft px-3.5 py-3 text-[14px] text-warn-ink">
      <p className="m-0">
        Please confirm your email: we sent a link to <strong className="break-all">{email}</strong>.
      </p>
      <form action={action} className="mt-2">
        {state.done ? (
          <p className="m-0 font-semibold">Sent. Check your inbox and spam folder.</p>
        ) : (
          <button type="submit" disabled={pending} className="font-semibold underline disabled:opacity-60">
            {pending ? "Sending…" : "Send it again"}
          </button>
        )}
        {state.error && <p role="alert" className="m-0 mt-1">{state.error}</p>}
      </form>
    </div>
  );
}
