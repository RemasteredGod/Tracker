import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { db, must, SetupError } from "./supabase";

/*
 * A small OAuth 2.1 authorization server for the MCP connector (single owner).
 *  - Apps identify themselves with a Client ID Metadata Document (an https
 *    client_id URL, see lib/oauth-cimd.ts) or register themselves with
 *    RFC 7591 dynamic client registration.
 *  - You approve them on /oauth/authorize while signed in to the tracker.
 *    Registration is not approval: only Allow sets approved_at.
 *  - Authorization code + PKCE (S256 only) → access token (1 h) + refresh
 *    token (90 days, rotated on every use).
 *  - Codes and tokens are random 256-bit strings stored only as SHA-256
 *    hashes, and every /api/mcp call re-checks its token against the
 *    database, so Disconnect takes effect on the app's next request.
 */

export const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_S = 90 * 24 * 60 * 60;
const CODE_TTL_S = 5 * 60;
/** Unapproved registrations are swept away after this long. */
export const PENDING_TTL_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export const SCOPE = "tracker";
export const SCOPES = [SCOPE];

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;

/** Runs a database write after the response is sent; Vercel drops bare promises. */
function background(task: () => PromiseLike<unknown>): void {
  const run = async () => {
    try {
      await task();
    } catch {
      // Housekeeping is best-effort: never fail a request over it.
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

// ── The issuer ──────────────────────────────────────────────────────
/*
 * AI apps compare the issuer character for character (ChatGPT does not
 * normalise trailing slashes, ports or casing; Gemini CLI rejects a missing
 * or mismatched `iss` outright), so it has to be one stable string. APP_URL
 * pins it; Vercel's production URL is the fallback; otherwise the request
 * host is used, which is what makes `next dev` work with no configuration.
 */
function canonicalBase(): string | null {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim().replace(/\/+$/, "");
  return vercel ? `https://${vercel}` : null;
}

export const isLoopbackHost = (hostname: string) =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";

function baseFrom(h: Headers, requestUrl?: string): string {
  let url: URL | null = null;
  try {
    url = requestUrl ? new URL(requestUrl) : null;
  } catch {
    url = null;
  }
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || url?.host || "localhost";
  const local = isLoopbackHost(host.replace(/:\d+$/, "")) && process.env.NODE_ENV !== "production";
  const proto =
    h.get("x-forwarded-proto")?.split(",")[0]?.trim() || (url ? url.protocol.replace(":", "") : local ? "http" : "https");
  return `${proto}://${host}`;
}

/** The OAuth issuer and the base of every URL this server advertises. */
export const issuerFor = (h: Headers, requestUrl?: string) => canonicalBase() ?? baseFrom(h, requestUrl);

export function issuer(req: Request): string {
  return issuerFor(req.headers, req.url);
}

export const mcpResource = (base: string) => `${base}/api/mcp`;

/**
 * The host this request arrived on, when it is not the configured issuer's
 * host. A Vercel preview deployment must never mint tokens under the
 * production issuer, and discovery must never advertise an issuer that does
 * not match the host the client fetched it from. Loopback is exempt outside
 * production so `next dev` keeps working with APP_URL set.
 */
export function wrongHostFor(h: Headers, requestUrl?: string): string | null {
  const canonical = canonicalBase();
  if (!canonical) return null;
  let want: string;
  let got: string;
  try {
    want = new URL(canonical).host;
    got = new URL(baseFrom(h, requestUrl)).host;
  } catch {
    return null;
  }
  if (want === got) return null;
  if (process.env.NODE_ENV !== "production" && isLoopbackHost(got.replace(/:\d+$/, ""))) return null;
  return want;
}

export function wrongHost(req: Request): string | null {
  return wrongHostFor(req.headers, req.url);
}

// ── Clients ─────────────────────────────────────────────────────────
export type ClientKind = "dcr" | "cimd" | "manual";

export interface OAuthClient {
  id: string;
  name: string;
  redirect_uris: string[];
  secret_hash: string | null;
  kind: ClientKind;
  client_uri: string | null;
  approved_at: string | null;
}

const CLIENT_FIELDS = "id,name,redirect_uris,secret_hash,kind,client_uri,approved_at";

/** Trims a name an app chose for itself down to a label we can display safely. */
export function cleanName(raw: unknown, fallback = "AI app"): string {
  if (typeof raw !== "string") return fallback;
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || fallback;
}

/**
 * A redirect URI may be registered when it is https on a public host, or
 * http on loopback (RFC 8252, for CLI agents and desktop apps). Query and
 * fragment are not allowed, so the stored value can be compared as a string.
 */
export function validRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  try {
    const u = new URL(raw);
    if (u.hash || u.search) return false;
    if (u.protocol === "https:") return !isLoopbackHost(u.hostname);
    return u.protocol === "http:" && isLoopbackHost(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Matches an authorization request's redirect_uri against the registered set:
 * exact string comparison, except http loopback, where RFC 8252 §7.3 requires
 * the port to be ignored (Claude Code and Gemini CLI pick a free port at run
 * time and register `http://localhost/callback`).
 */
export function matchRedirectUri(registered: string[], requested: unknown): string | null {
  if (typeof requested !== "string" || requested.length > 2000) return null;
  if (registered.includes(requested)) return requested;
  let asked: URL;
  try {
    asked = new URL(requested);
  } catch {
    return null;
  }
  if (asked.protocol !== "http:" || !isLoopbackHost(asked.hostname) || asked.search || asked.hash) return null;
  for (const raw of registered) {
    try {
      const reg = new URL(raw);
      if (reg.protocol === "http:" && reg.hostname === asked.hostname && reg.pathname === asked.pathname) return requested;
    } catch {
      // Ignore an unparsable stored value.
    }
  }
  return null;
}

export async function registerClient(input: {
  name: string;
  redirect_uris: string[];
  wantsSecret: boolean;
  kind?: ClientKind;
  /** "manual" clients belong to the account that added them. */
  ownerUserId?: string;
}): Promise<{ id: string; secret: string | null }> {
  const id = `trk_client_${randomBytes(16).toString("hex")}`;
  const clientSecret = input.wantsSecret ? secret("trk_cs") : null;
  must(
    await db().from("oauth_clients").insert({
      id,
      name: cleanName(input.name),
      redirect_uris: input.redirect_uris,
      secret_hash: clientSecret ? sha256(clientSecret) : null,
      kind: input.kind ?? "dcr",
      owner_user_id: input.kind === "manual" ? input.ownerUserId ?? null : null,
    }),
  );
  return { id, secret: clientSecret };
}

export async function getClient(id: unknown): Promise<OAuthClient | null> {
  if (typeof id !== "string" || !id || id.length > 500) return null;
  const { data, error } = await db().from("oauth_clients").select(CLIENT_FIELDS).eq("id", id).maybeSingle();
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") throw new SetupError(error.message);
    return null;
  }
  return (data as OAuthClient | null) ?? null;
}

/**
 * Pressing Allow: records that this account approved this app (oauth_grants),
 * which is what its codes and tokens hang on. Claude's or ChatGPT's client id
 * is shared by every account that connects it, so approval is per account.
 */
export async function approveClient(id: string, userId: string): Promise<void> {
  must(await db().from("oauth_grants").upsert({ user_id: userId, client_id: id }, { onConflict: "user_id,client_id", ignoreDuplicates: true }));
  must(await db().from("oauth_clients").update({ approved_at: new Date().toISOString() }).eq("id", id).is("approved_at", null));
}

/** Checks the client secret for apps registered with one; public (PKCE-only) clients pass. */
export function clientAuthenticated(client: OAuthClient, provided: string | null): boolean {
  if (!client.secret_hash) return true;
  if (!provided) return false;
  const a = Buffer.from(sha256(provided));
  const b = Buffer.from(client.secret_hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Disconnects an app from one account: deletes that account's grant and (by
 * cascade) its tokens. Other accounts that connected the same app keep theirs.
 * An app this account added by hand is deleted outright. Activity stays.
 */
export async function revokeClient(id: string, userId: string): Promise<void> {
  must(await db().from("oauth_grants").delete().eq("user_id", userId).eq("client_id", id));
  must(await db().from("oauth_clients").delete().eq("id", id).eq("kind", "manual").eq("owner_user_id", userId));
}

/** Disconnects every app from one account. The answer to a leaked password or a changed APP_URL. */
export async function revokeAllClients(userId: string): Promise<number> {
  const rows = must<{ client_id: string }[]>(await db().from("oauth_grants").delete().eq("user_id", userId).select("client_id"));
  must(await db().from("oauth_clients").delete().eq("kind", "manual").eq("owner_user_id", userId));
  return rows.length;
}

/** The apps one account has connected, newest first, for Settings → AI connections. */
export async function grantsFor(userId: string): Promise<{ client_id: string; approved_at: string; last_used_at: string | null; client: OAuthClient & { created_at: string } }[]> {
  const rows = must<{ client_id: string; approved_at: string; last_used_at: string | null; oauth_clients: (OAuthClient & { created_at: string }) | null }[]>(
    await db().from("oauth_grants")
      .select(`client_id,approved_at,last_used_at,oauth_clients(${CLIENT_FIELDS},created_at)`)
      .eq("user_id", userId)
      .order("approved_at", { ascending: false }),
  );
  return rows.filter((r) => r.oauth_clients).map((r) => ({ client_id: r.client_id, approved_at: r.approved_at, last_used_at: r.last_used_at, client: r.oauth_clients! }));
}

// ── Codes ───────────────────────────────────────────────────────────
export async function createCode(clientId: string, redirectUri: string, codeChallenge: string, userId: string): Promise<string> {
  const code = secret("trk_code");
  must(
    await db().from("oauth_codes").insert({
      code_hash: sha256(code),
      client_id: clientId,
      user_id: userId,
      redirect_uri: redirectUri,
      code_challenge: codeChallenge,
      expires_at: new Date(Date.now() + CODE_TTL_S * 1000).toISOString(),
    }),
  );
  return code;
}

/** Single use: the delete-returning makes a replayed code invalid_grant. */
export async function consumeCode(code: string): Promise<{ client_id: string; user_id: string; redirect_uri: string; code_challenge: string } | null> {
  if (!code.startsWith("trk_code_") || code.length > 200) return null;
  const { data } = await db().from("oauth_codes").delete().eq("code_hash", sha256(code))
    .select("client_id,user_id,redirect_uri,code_challenge,expires_at").maybeSingle();
  const row = data as { client_id: string; user_id: string; redirect_uri: string; code_challenge: string; expires_at: string } | null;
  if (!row || Date.parse(row.expires_at) < Date.now()) return null;
  return row;
}

export const S256_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Builds the authorization response. `iss` goes on every response, success or
 * error (RFC 9207): ChatGPT's stable redirect URI depends on it and Gemini
 * CLI rejects a response without it.
 */
export function authRedirect(redirectUri: string, base: string, params: Record<string, string | null | undefined>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  url.searchParams.set("iss", base);
  return url.toString();
}

export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Tokens ──────────────────────────────────────────────────────────
/** Tokens for one account's grant. Null when that grant is gone (disconnected after the code was issued). */
export async function issueTokens(clientId: string, userId: string) {
  const access = secret("trk_at");
  const refresh = secret("trk_rt");
  const now = Date.now();
  const { error } = await db().from("oauth_tokens").insert([
    { token_hash: sha256(access), client_id: clientId, user_id: userId, kind: "access", expires_at: new Date(now + ACCESS_TTL_S * 1000).toISOString() },
    { token_hash: sha256(refresh), client_id: clientId, user_id: userId, kind: "refresh", expires_at: new Date(now + REFRESH_TTL_S * 1000).toISOString() },
  ]);
  if (error?.code === "23503") return null; // foreign key: no grant any more
  must({ data: null, error });
  background(housekeeping);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: SCOPE };
}

/** Rotates a refresh token: the old one stops working the moment it is used. Returns the account it belongs to. */
export async function useRefreshToken(refresh: string, clientId: string): Promise<string | null> {
  if (!refresh.startsWith("trk_rt_") || refresh.length > 200) return null;
  const { data } = await db().from("oauth_tokens").delete()
    .eq("token_hash", sha256(refresh)).eq("kind", "refresh").eq("client_id", clientId)
    .select("user_id,expires_at,revoked").maybeSingle();
  const row = data as { user_id: string; expires_at: string; revoked: boolean } | null;
  return row && !row.revoked && Date.parse(row.expires_at) > Date.now() ? row.user_id : null;
}

/** RFC 7009: deletes a token belonging to this client. Unknown tokens are a no-op. */
export async function revokeToken(raw: string, clientId: string): Promise<void> {
  if (!raw || raw.length > 200) return;
  await db().from("oauth_tokens").delete().eq("token_hash", sha256(raw)).eq("client_id", clientId);
}

/**
 * Who is calling an MCP tool. F-003 (agent keys) adds kind: "key" and
 * narrower scopes without reshaping this.
 */
export interface Caller {
  kind: "oauth";
  /** The account that approved this app: every tool runs as this account and sees only its data. */
  userId: string;
  /** client_id, or the key id for F-003. */
  id: string;
  /** Display name, written to agent_activity. */
  name: string;
  /** ["tracker"] = read and write. */
  scopes: string[];
  /** Unix seconds, for the SDK's authInfo. */
  expiresAt?: number;
}

/**
 * The single entry point for bearer authentication; it dispatches on the
 * token prefix so new credential kinds slot in here. Every call is one
 * primary-key lookup against the database, which is what makes Disconnect
 * take effect immediately.
 */
export async function verifyBearer(raw: string | null): Promise<Caller | null> {
  if (!raw || raw.length > 400) return null;
  if (raw.startsWith("trk_at_")) return verifyAccessToken(raw);
  return null;
}

async function verifyAccessToken(raw: string): Promise<Caller | null> {
  const { data, error } = await db().from("oauth_tokens")
    .select("client_id,user_id,expires_at,revoked,oauth_clients(name,approved_at)")
    .eq("token_hash", sha256(raw)).eq("kind", "access").maybeSingle();
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") throw new SetupError(error.message);
    return null;
  }
  const row = data as
    | { client_id: string; user_id: string; expires_at: string; revoked: boolean; oauth_clients: { name: string; approved_at: string | null } | null }
    | null;
  if (!row || row.revoked || Date.parse(row.expires_at) < Date.now()) return null;
  if (!row.oauth_clients?.approved_at) return null;
  // The token exists only while its grant does (foreign key, on delete cascade), so it was approved by this account.
  background(() => db().from("oauth_grants").update({ last_used_at: new Date().toISOString() }).eq("user_id", row.user_id).eq("client_id", row.client_id));
  background(() => db().from("oauth_clients").update({ last_used_at: new Date().toISOString() }).eq("id", row.client_id));
  return {
    kind: "oauth",
    userId: row.user_id,
    id: row.client_id,
    name: row.oauth_clients?.name ?? "AI app",
    scopes: SCOPES,
    expiresAt: Math.floor(Date.parse(row.expires_at) / 1000),
  };
}

/** Drops expired codes and tokens, never-approved registrations and stale activity. */
export async function housekeeping(): Promise<void> {
  const now = new Date().toISOString();
  const sb = db();
  await Promise.allSettled([
    sb.from("oauth_tokens").delete().lt("expires_at", now),
    sb.from("oauth_codes").delete().lt("expires_at", now),
    sb.from("oauth_clients").delete().is("approved_at", null).lt("created_at", new Date(Date.now() - PENDING_TTL_MS).toISOString()),
    sb.from("agent_activity").delete().lt("created_at", new Date(Date.now() - ACTIVITY_TTL_MS).toISOString()),
  ]);
}

export const runHousekeeping = () => background(housekeeping);

// ── HTTP helpers ────────────────────────────────────────────────────
/*
 * MCP clients call these endpoints from a browser (Claude's web app) and from
 * their own servers, so every public document allows any origin. Nothing here
 * reads a cookie, and no endpoint allows credentials: a session cookie alone
 * must never authorise MCP. Mcp-Method and Mcp-Name are on the list so a
 * client probing the 2026-07-28 protocol is not blocked by a failed preflight.
 */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS_HEADERS, ...extra },
  });
}

export function oauthError(error: string, description: string, status = 400, extra: Record<string, string> = {}): Response {
  return json({ error, error_description: description }, status, extra);
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

/** 404 on a host that is not the configured issuer's (see wrongHost). */
export const wrongHostResponse = (expected: string) => json({ error: "wrong_host", expected }, 404);

/**
 * Wraps a route body so a missing database answers `temporarily_unavailable`
 * instead of a stack trace, and nothing else leaks an internal message.
 */
export async function guarded(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof SetupError) {
      return oauthError("temporarily_unavailable", "The connector isn't set up yet: run supabase/schema.sql.", 503, { "Retry-After": "600" });
    }
    console.error("[oauth]", e);
    return oauthError("server_error", "Something went wrong.", 500);
  }
}

/** Reads client credentials from HTTP Basic or the form body (RFC 6749 §2.3.1). */
export function clientCredentials(req: Request, params: URLSearchParams): { id: string | null; secret: string | null } {
  const header = req.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice(6).trim(), "base64").toString();
    const at = decoded.indexOf(":");
    if (at >= 0) {
      try {
        return { id: decodeURIComponent(decoded.slice(0, at)), secret: decodeURIComponent(decoded.slice(at + 1)) };
      } catch {
        // Malformed percent-encoding: no usable credentials, so invalid_client.
        return { id: null, secret: null };
      }
    }
  }
  return { id: params.get("client_id"), secret: params.get("client_secret") };
}

/** Accepts both bodies: Claude posts form-encoded, some clients post JSON. */
export async function formOrJson(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) if (v !== null && v !== undefined) params.set(k, String(v));
    return params;
  }
  return new URLSearchParams(await req.text());
}

/**
 * RFC 8707: a token may only be bound to this server's one resource. The
 * resource is re-derived from the issuer on every check, so there is no
 * per-token column to drift.
 */
export function resourceMismatch(params: URLSearchParams | string | null, base: string): boolean {
  const asked = typeof params === "string" || params === null ? params : params.get("resource");
  if (!asked) return false;
  const want = mcpResource(base);
  return asked !== want && asked.replace(/\/+$/, "") !== want;
}
