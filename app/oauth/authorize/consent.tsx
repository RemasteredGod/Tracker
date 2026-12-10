"use client";

import { useState } from "react";

export interface AuthorizeRequest {
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  state: string | null;
  resource: string | null;
}

/**
 * Allow and Deny. Both post to /api/oauth/decide and then navigate: the CSP's
 * `form-action 'self'` would block a form that redirected to the app, and
 * `connect-src 'self'` allows this fetch.
 */
export function Consent({ request }: { request: AuthorizeRequest }) {
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (approve: boolean) => {
    setPending(approve ? "allow" : "deny");
    setError(null);
    try {
      const res = await fetch("/api/oauth/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, approve }),
      });
      const body = (await res.json().catch(() => ({}))) as { redirect?: string; error?: string };
      if (!res.ok || !body.redirect) throw new Error(body.error ?? "Something went wrong.");
      window.location.assign(body.redirect);
    } catch (e) {
      setPending(null);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  return (
    <div className="flex flex-col gap-3 pt-1.5">
      {error && <p role="alert" className="rounded-[10px] border border-warn/30 bg-accent-soft px-3 py-2 text-warn-ink">{error}</p>}
      <div className="flex gap-2.5">
        <button type="button" className="inline-flex h-12 flex-1 items-center justify-center rounded-[10px] border-[1.5px] border-ink bg-card font-bold text-ink hover:bg-raised disabled:opacity-60" disabled={pending !== null} onClick={() => go(false)}>
          {pending === "deny" ? "Cancelling…" : "Deny"}
        </button>
        <button type="button" className="inline-flex h-12 flex-1 items-center justify-center rounded-[10px] bg-solid font-extrabold text-solid-ink hover:opacity-90 disabled:opacity-60" disabled={pending !== null} onClick={() => go(true)}>
          {pending === "allow" ? "Connecting…" : "Allow"}
        </button>
      </div>
    </div>
  );
}
