"use client";

import { useState, useTransition } from "react";
import { addManualClient, disconnectAll } from "@/app/ai-actions";
import { Dialog, Label } from "@/components/dialog";
import { btn, field } from "@/components/ui";

export function CopyUrl({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 overflow-x-auto rounded-md bg-raised px-2.5 py-1.5 font-mono text-[13px] text-ink">{url}</code>
      <button
        type="button"
        className={btn.secondary}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          } catch {
            setDone(false);
          }
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** Disconnecting every app is not undoable, so it goes behind a confirmation. */
export function DisconnectAll({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  if (!count) return null;
  return (
    <>
      <button type="button" className={btn.danger} onClick={() => setOpen(true)}>
        Disconnect all
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Disconnect every AI app?">
        <p className="text-muted">
          {count === 1 ? "The connected app" : `All ${count} connected apps`} will lose access immediately. Each one has to
          ask again, and you have to press Allow again. Nothing in Yearlong is deleted.
        </p>
        <p className="text-xs text-dim">
          This is also what to press after changing your password or if you think a connection has leaked: AI tokens are
          separate from your browser sessions on purpose, so a password change alone doesn&apos;t revoke them.
        </p>
        <div className="flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.danger}
            disabled={pending}
            onClick={() =>
              start(async () => {
                await disconnectAll();
                setOpen(false);
              })
            }
          >
            {pending ? "Disconnecting…" : "Disconnect all"}
          </button>
        </div>
      </Dialog>
    </>
  );
}

/**
 * Manual pre-registration, for an app whose own registration doesn't work
 * (the Gemini app asks for a client ID and secret in that case).
 */
export function AddManualApp() {
  const [name, setName] = useState("");
  const [uri, setUri] = useState("");
  const [wantsSecret, setWantsSecret] = useState(false);
  const [result, setResult] = useState<{ client_id: string; client_secret: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <details className="rounded-[10px] border border-edge px-3.5 py-3 text-[13px]">
      <summary className="cursor-pointer font-semibold text-muted">Add an app manually</summary>
      <p className="pt-2 text-xs text-dim">
        Only needed when an app can&apos;t register itself and asks you for a client ID and secret. You still have to press
        Allow when it sends you here; an app that isn&apos;t allowed within a day is removed, like any other unapproved one.
      </p>
      <div className="flex flex-col gap-2.5 pt-3">
        <Label text="App name">
          <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Gemini" />
        </Label>
        <Label text="Return address (redirect URI)">
          <input className={field} value={uri} onChange={(e) => setUri(e.target.value)} placeholder="https://example.com/oauth/callback" />
        </Label>
        <label className="flex items-center gap-2 text-muted">
          <input type="checkbox" className="size-4 accent-ink" checked={wantsSecret} onChange={(e) => setWantsSecret(e.target.checked)} />
          This app needs a client secret
        </label>
        {error && <p className="rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-warn-ink">{error}</p>}
        {result && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-edge bg-raised px-3 py-2">
            <span className="font-semibold">Added. Copy these into the app now.</span>
            <code className="overflow-x-auto font-mono text-xs">client_id: {result.client_id}</code>
            {result.client_secret && (
              <code className="overflow-x-auto font-mono text-xs">client_secret: {result.client_secret}</code>
            )}
            {result.client_secret && <span className="text-xs text-dim">The secret is only shown once.</span>}
          </div>
        )}
        <button
          type="button"
          className={`${btn.secondary} w-fit`}
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              setResult(null);
              const res = await addManualClient({ name, redirect_uri: uri, wantsSecret });
              if (res.ok) {
                setResult({ client_id: res.client_id, client_secret: res.client_secret });
                setName("");
                setUri("");
              } else {
                setError(res.error);
              }
            })
          }
        >
          {pending ? "Adding…" : "Add app"}
        </button>
      </div>
    </details>
  );
}
