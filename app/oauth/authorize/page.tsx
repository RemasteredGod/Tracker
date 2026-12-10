import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { IconAlert, IconCheck, IconLock } from "@/components/icons";
import { hasSession } from "@/lib/auth";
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

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-5 py-16 text-sm">
      <div className="flex w-full max-w-[420px] flex-col gap-5">
        <div className="flex size-10 items-center justify-center rounded-[11px] bg-accent text-accent-ink">
          <IconCheck size={22} />
        </div>
        {children}
      </div>
    </div>
  );
}

/** An on-page dead end: nothing is redirected anywhere, so this can't be an open redirect. */
function Problem({ message }: { message: string }) {
  return (
    <Shell>
      <h1 className="text-xl font-semibold tracking-[-0.02em]">Can&apos;t connect this app</h1>
      <p className="text-muted">{message}</p>
      <p className="text-xs text-dim">Nothing was connected and the app wasn&apos;t sent back to.</p>
    </Shell>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[13px] text-warn-ink">
      <IconAlert size={15} />
      <span>{children}</span>
    </p>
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
  if (!(await hasSession())) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize${query(p)}`)}`);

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
    <Shell>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Connect {client.name} to Yearlong?</h1>
        <p className="text-[13px] text-dim">
          {verified ? (
            <>
              Verified: this name comes from <span className="font-medium text-muted">{domain}</span>.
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

      <div className="flex flex-col gap-2 rounded-lg border border-edge bg-card px-3.5 py-3">
        <span className="text-[13px] font-medium">What it will be able to do</span>
        <ul className="flex flex-col gap-1 text-[13px] text-muted">
          <li>Read and change your tasks, habits, goals and journal.</li>
          <li>Delete tasks.</li>
          <li>It can&apos;t see your calendar events or anyone&apos;s bookings.</li>
        </ul>
        <span className="text-xs text-dim">
          Every change is listed under Settings → AI connections, where you can disconnect it at any time.
        </span>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-dim">
        <IconLock size={12} />
        Returns to {host}
      </p>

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
