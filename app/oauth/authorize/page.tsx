import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { IconAlert, IconCheck, IconClose, IconLock } from "@/components/icons";
import { Logo } from "@/components/shell/nav";
import { displayName, hasSession } from "@/lib/auth";
import {
  authRedirect, issuerFor, matchRedirectUri, type OAuthClient, resourceMismatch, S256_CHALLENGE, wrongHostFor,
} from "@/lib/oauth";
import { resolveClient } from "@/lib/oauth-cimd";
import { allLoopback, nameHostWarning } from "@/lib/oauth-trust";
import { SetupError } from "@/lib/supabase";
import { Consent } from "./consent";

export const metadata: Metadata = { title: "Connect an app · Yearlong" };
export const dynamic = "force-dynamic";
// A metadata-document fetch plus a couple of database reads has to fit well
// inside the budget a client allows a sign-in page.
export const maxDuration = 20;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function query(p: Params): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    const value = one(v);
    if (value !== null) search.set(k, value);
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** The Yearlong mark drawn on a track-red tile (fixed colours, same in both themes). */
function YearlongTile() {
  return (
    <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent">
      <svg width="28" height="28" viewBox="0 0 30 30">
        <rect x="1.5" y="4" width="27" height="22" rx="4" fill="#fff" />
        <rect x="1.5" y="4" width="27" height="6" rx="3" fill="#1D3FA6" />
        <path d="M7 15.5h16M7 20.5h10" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** Brand line above a single white card, centred on the ground colour. */
function Shell({ labelledBy, children }: { labelledBy: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg px-5 py-12">
      <div className="flex items-center gap-2.5">
        <Logo size={28} />
        <span className="text-[24px] leading-none font-black tracking-[.03em] uppercase" style={{ fontStretch: "62%" }}>
          Yearlong
        </span>
        <span className="text-dim">· Connect an app</span>
      </div>
      <section
        aria-labelledby={labelledBy}
        className="flex w-full max-w-[500px] flex-col gap-4 rounded-2xl border border-edge bg-card px-5 py-6 shadow-[0_30px_50px_-34px_rgba(20,20,20,.5)] sm:px-[30px] sm:py-7"
      >
        {children}
      </section>
    </div>
  );
}

const headingClass = "m-0 text-[28px] leading-[1.05] font-black sm:text-[32px]";

/** An on-page dead end: nothing is redirected anywhere, so this can't be an open redirect. */
function Problem({ message }: { message: string }) {
  return (
    <Shell labelledBy="oauth-problem">
      <h1 id="oauth-problem" className={headingClass} style={{ fontStretch: "72%" }}>
        Can&apos;t connect this app
      </h1>
      <p className="text-muted">{message}</p>
      <p className="text-[13px] text-dim">Nothing was connected and the app wasn&apos;t sent back to.</p>
    </Shell>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-[10px] border border-warn/30 bg-accent-soft px-3 py-2 text-[13px] text-warn-ink">
      <IconAlert size={15} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Permission({ allowed, children }: { allowed: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-t border-rule px-4 py-2.5">
      {allowed ? (
        <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-solid text-solid-ink">
          <IconCheck size={12} strokeWidth={3.4} />
        </span>
      ) : (
        <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-edge-2 text-dim">
          <IconClose size={10} strokeWidth={3} />
        </span>
      )}
      <span className={allowed ? "font-semibold" : "text-muted"}>{children}</span>
    </li>
  );
}

/**
 * The OAuth consent screen: the one place an app gets access, and it only
 * ever happens because you pressed Allow. proxy.ts sends a signed-out visitor
 * to /login first, keeping every query parameter, so reaching this page means
 * it is you.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const h = await headers();

  const expected = wrongHostFor(h);
  if (expected) notFound();

  // The session can lapse between the proxy and this render; keep the request.
  if (!(await hasSession())) redirect(`/signin?next=${encodeURIComponent(`/oauth/authorize${query(p)}`)}`);

  const base = issuerFor(h);
  const clientId = one(p.client_id);

  let client: OAuthClient;
  let verified: boolean;
  let stale: boolean;
  try {
    const resolved = await resolveClient(clientId);
    if (!resolved.ok) return <Problem message={resolved.error} />;
    client = resolved.client;
    verified = resolved.client.kind === "cimd";
    stale = resolved.stale;
  } catch (e) {
    if (e instanceof SetupError) {
      return <Problem message="The connector tables are missing. Run supabase/schema.sql in the Supabase SQL editor, then try again." />;
    }
    throw e;
  }

  // With exactly one registered return address an app may leave it out.
  const asked = one(p.redirect_uri) ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0] : null);
  const redirectUri = asked ? matchRedirectUri(client.redirect_uris, asked) : null;
  if (!redirectUri) {
    return <Problem message="The app sent a return address it hasn't registered, so the request was stopped." />;
  }

  // Past this point the app is known, so failures are reported to its own
  // return address with error, state and iss — never rendered here.
  const rawState = one(p.state);
  // An oversized state is not echoed back: report the error without it.
  const state = rawState && rawState.length <= 2048 ? rawState : null;
  const back = (error: string, description: string) =>
    redirect(authRedirect(redirectUri, base, { error, error_description: description, state }));

  if (rawState && !state) back("invalid_request", "state is too long.");
  if (one(p.response_type) !== "code") back("unsupported_response_type", "Only response_type=code is supported.");
  const challenge = one(p.code_challenge);
  if (!challenge || one(p.code_challenge_method) !== "S256" || !S256_CHALLENGE.test(challenge)) {
    back("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  const resource = one(p.resource);
  if (resourceMismatch(resource, base)) back("invalid_target", "`resource` must be this connector's MCP URL.");

  const host = new URL(redirectUri).host;
  const domain = verified ? new URL(client.id).host : host;
  const mismatch = nameHostWarning(client.name, host);
  const localOnly = allLoopback(client.redirect_uris);

  return (
    <Shell labelledBy="oauth-title">
      <div aria-hidden="true" className="flex items-center gap-3">
        <span className="font-cond flex size-12 shrink-0 items-center justify-center rounded-xl bg-active text-[22px]">
          {(client.name.trim()[0] ?? "?").toUpperCase()}
        </span>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-faint">
          <path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4" />
        </svg>
        <YearlongTile />
      </div>

      <div className="flex flex-col gap-2.5">
        <h1 id="oauth-title" className={headingClass} style={{ fontStretch: "72%" }}>
          Connect {client.name} to Yearlong?
        </h1>
        <p className="text-muted">
          {client.name} is asking to use Yearlong as a tool. You&apos;re signed in as{" "}
          <b className="font-bold text-ink">{displayName()}</b>.
        </p>
        <p className="text-[13px] text-dim">
          {verified ? (
            <>
              Verified: this name comes from <span className="font-semibold text-muted">{domain}</span>.
            </>
          ) : (
            <>This name is what the app calls itself; it isn&apos;t verified.</>
          )}
        </p>
      </div>

      {mismatch && <Warning>{mismatch}</Warning>}
      {localOnly && (
        <Warning>
          This app only returns to this computer. Any program running here could be asking. Only continue if you just started
          it yourself.
        </Warning>
      )}
      {stale && <Warning>Could not re-check this app&apos;s details just now, so the last known ones are shown.</Warning>}

      <div className="overflow-hidden rounded-xl border border-edge">
        <div className="bg-raised px-4 py-2.5 text-[13px] font-bold text-muted">{client.name} will be able to</div>
        <ul>
          <Permission allowed>Read and change your tasks, habits, goals and journal</Permission>
          <Permission allowed>Delete tasks</Permission>
          <Permission allowed={false}>It can&apos;t see your calendar events or anyone&apos;s bookings</Permission>
        </ul>
      </div>

      <div className="flex flex-col gap-1.5 text-[13.5px] text-dim">
        <p>Every change is listed under Settings → AI connections, where you can disconnect it at any time. Only allow apps you trust.</p>
        <p className="flex items-center gap-1.5">
          <IconLock size={13} />
          Returns to {host}
        </p>
      </div>

      <Consent
        request={{
          client_id: client.id,
          redirect_uri: redirectUri,
          code_challenge: challenge!,
          state,
          resource,
        }}
      />
    </Shell>
  );
}
