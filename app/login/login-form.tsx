"use client";

import { useActionState, useEffect, useState } from "react";
import { IconAlert, IconEye, IconEyeOff } from "@/components/icons";
import { login, type LoginState } from "./actions";

const initial: LoginState = { error: null, retryAfter: 0, attempt: 0 };

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, initial);
  const [showPassword, setShowPassword] = useState(false);
  const [lockedFor, setLockedFor] = useState(0);

  // Count down the lockout after each failed attempt.
  useEffect(() => {
    if (!state.retryAfter) return;
    setLockedFor(state.retryAfter);
    const timer = setInterval(() => {
      setLockedFor((s) => {
        if (s <= 1) clearInterval(timer);
        return Math.max(0, s - 1);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  const locked = lockedFor > 0;
  const invalid = !!state.error && state.retryAfter > 0;

  return (
    <>
      {state.error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-accent-soft px-3.5 py-3 text-[14px] text-warn-ink">
          <IconAlert className="mt-px shrink-0" />
          <span>
            {state.error}
            {locked && ` You can try again in ${lockedFor >= 90 ? `${Math.ceil(lockedFor / 60)} minutes` : `${lockedFor} second${lockedFor === 1 ? "" : "s"}`}.`}
          </span>
        </div>
      )}

      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-id" className="text-[14px] font-semibold text-muted">ID</label>
          <input
            id="login-id"
            name="id"
            defaultValue={state.id}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            autoFocus
            className="h-12 rounded-xl border border-edge-2 bg-card px-3.5 text-[16px] text-ink outline-none focus:border-accent"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="login-password" className="text-[14px] font-semibold text-muted">Password</label>
          <div
            className={`flex h-12 items-center rounded-xl border bg-card pr-1 pl-3.5 focus-within:border-accent ${invalid ? "border-warn" : "border-edge-2"}`}
          >
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={invalid || undefined}
              required
              className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="flex size-[34px] items-center justify-center rounded-md text-dim hover:text-ink"
            >
              {showPassword ? <IconEyeOff size={17} /> : <IconEye size={17} />}
            </button>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2.5">
          <input type="checkbox" name="remember" defaultChecked className="size-5 accent-accent" />
          <span className="flex flex-col"><span className="text-[14px]">Remember this device</span><span className="text-[13px] text-dim">Stay signed in for 30 days</span></span>
        </label>
        <button
          type="submit"
          disabled={locked || pending}
          className="flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-accent text-[16px] font-bold text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-edge disabled:text-muted"
        >
          {locked && <span className="font-mono text-[13px]">{Math.floor(lockedFor / 60)}:{String(lockedFor % 60).padStart(2, "0")}</span>}
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </>
  );
}
