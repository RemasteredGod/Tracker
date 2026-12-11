import { headers } from "next/headers";
import { disconnectApp } from "@/app/ai-actions";
import { appTimeZone, formatClock, formatShortDate, zoned } from "@/lib/dates";
import { MORNING_PROMPT } from "@/lib/morning-prompt";
import { grantsFor, issuerFor, mcpResource } from "@/lib/oauth";
import { db } from "@/lib/supabase";
import { me, udb } from "@/lib/tenant";
import { AddManualApp, CopyUrl, DisconnectAll } from "./ai-connections-client";

interface AppRow {
  id: string;
  name: string;
  kind: string;
  client_uri: string | null;
  redirect_uris: string[];
  approved_at: string | null;
  created_at: string;
  last_used_at: string | null;
}
interface ActivityRow { id: string; client_name: string; tool: string; summary: string; created_at: string }

function when(ts: string): string {
  const z = zoned(new Date(ts), appTimeZone());
  return `${formatShortDate(z.iso)} ${formatClock(z.minutes)}`;
}

/** The domain the consent page showed: the metadata document's host for a verified app, else where it returns. */
function domainOf(a: AppRow): string {
  try {
    return new URL(a.kind === "cimd" ? a.id : (a.redirect_uris[0] ?? "")).host;
  } catch {
    return "unknown";
  }
}

/**
 * Settings → AI connections: the connector URL, every connected app with a
 * Disconnect button, Disconnect all, and every change the apps have made.
 *
 * F-003 (agent keys) adds an "Agent keys" section below "Connected apps".
 */
export async function AiConnections() {
  const h = await headers();
  const base = issuerFor(h);
  const user = me();
  const unpinned = user.isOwner && !process.env.APP_URL?.trim() && process.env.NODE_ENV === "production";

  let approved: AppRow[] = [];
  let pending = 0;
  let activity: ActivityRow[] = [];
  let missing = false;
  try {
    // Only this account's connections and activity. An app's registration is shared (every
    // account that connects Claude uses the same client), but approval and tokens are per account.
    const [grants, manual, acts] = await Promise.all([
      grantsFor(user.userId),
      db().from("oauth_clients").select("id").eq("kind", "manual").eq("owner_user_id", user.userId),
      udb().from("agent_activity").select("id,client_name,tool,summary,created_at").order("created_at", { ascending: false }).limit(50),
    ]);
    if (manual.error || acts.error) missing = true;
    approved = grants.map((g) => ({ ...g.client, approved_at: g.approved_at, last_used_at: g.last_used_at }));
    const connected = new Set(approved.map((a) => a.id));
    pending = ((manual.data ?? []) as { id: string }[]).filter((m) => !connected.has(m.id)).length;
    activity = (acts.data ?? []) as ActivityRow[];
  } catch {
    missing = true;
  }

  return (
    <div className="flex flex-col gap-5">
      {missing && (
        <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn-ink">
          The AI connection tables are missing. Re-run <span className="font-mono">supabase/schema.sql</span> in the Supabase
          SQL editor.
        </p>
      )}
      {unpinned && (
        <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn-ink">
          <span className="font-mono">APP_URL</span> isn&apos;t set, so the connector is advertising{" "}
          <span className="font-mono">{base}</span>, taken from this request. AI apps compare that address character for
          character: pin it in your environment variables, or a connection can break the next time the host differs.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Connector URL</span>
        <span className="text-xs text-dim">
          Add this as a custom connector in Claude, ChatGPT (developer mode), the Gemini app, or any MCP agent. You&apos;ll be
          asked to sign in here and press Allow. See the README for the exact menu in each app.
        </span>
        <CopyUrl url={mcpResource(base)} />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold">Connected apps</span>
          <DisconnectAll count={approved.length} />
        </div>
        {approved.length === 0 ? (
          <span className="text-[13px] text-dim">None yet.</span>
        ) : (
          <ul className="flex flex-col divide-y divide-rule rounded-[10px] border border-edge">
            {approved.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">{a.name}</span>
                  <span className="truncate text-xs text-dim">
                    {domainOf(a)}
                    {a.kind === "cimd" ? " · verified" : " · name not verified"}
                  </span>
                  <span className="text-xs text-dim">
                    Connected {when(a.approved_at!)} · {a.last_used_at ? `last used ${when(a.last_used_at)}` : "not used yet"}
                  </span>
                </div>
                <form action={disconnectApp.bind(null, a.id)}>
                  <button className="inline-flex h-8 items-center rounded-lg border border-warn/40 px-3 text-[13px] font-semibold text-warn-ink hover:bg-accent-soft">
                    Disconnect
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <span className="text-xs text-dim">
          Disconnecting takes effect on the app&apos;s next request: every call re-checks its token.
          {pending > 0 && ` ${pending} app${pending === 1 ? "" : "s"} registered but was never approved; those are removed after a day.`}
        </span>
      </div>

      <AddManualApp />

      <div className="flex flex-col gap-2">
        <span className="font-semibold">Recent AI changes</span>
        {activity.length === 0 ? (
          <span className="text-[13px] text-dim">No changes yet.</span>
        ) : (
          <ul className="flex max-h-[360px] flex-col divide-y divide-rule overflow-y-auto rounded-lg border border-edge">
            {activity.map((r) => (
              <li key={r.id} className="flex flex-col gap-0.5 px-3 py-2">
                <span className="text-[13px] text-ink">{r.summary}</span>
                <span className="text-xs text-dim">
                  <span className="text-muted">{r.client_name}</span> · {r.tool} · {when(r.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <span className="text-xs text-dim">The last 50 changes. Entries older than 90 days are deleted.</span>
      </div>

      <details className="text-xs text-dim">
        <summary className="cursor-pointer font-semibold text-muted">Morning check-in prompt</summary>
        <p className="pt-2">
          Use the connector&apos;s “morning_checkin” prompt, or paste this into a scheduled task in Claude Cowork (e.g.
          weekdays 8:00):
        </p>
        <pre className="mt-2 whitespace-pre-wrap rounded-md bg-raised p-3 font-mono text-[12px] text-ink">{MORNING_PROMPT}</pre>
      </details>
    </div>
  );
}
