import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { cleanName, getClient, isLoopbackHost, type OAuthClient, validRedirectUri } from "./oauth";
import { db, must } from "./supabase";

/*
 * Client ID Metadata Documents: the client_id is an https URL that serves the
 * app's own OAuth metadata. This is the registration path the MCP spec
 * prefers, and the one Claude and ChatGPT use, because it needs no insert
 * from a stranger and gives the consent page a domain it can verify.
 *
 * Fetching a URL an unauthenticated caller chose is an SSRF primitive, so the
 * spec's abuse protections are all applied here: https only, DNS resolved and
 * checked against every private range before the request, no redirects, a
 * short timeout, a JSON content type and a hard size cap.
 */

const MAX_ID_LEN = 500;
const MAX_BODY_BYTES = 64 * 1024;
const FETCH_TIMEOUT_MS = 5000;
const MIN_TTL_MS = 5 * 60 * 1000;
const MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/** Local metadata documents, for the smoke test only. Never honoured in production. */
const allowInsecure = () => process.env.NODE_ENV !== "production" && process.env.OAUTH_CIMD_ALLOW_INSECURE === "1";

export type CimdResult =
  | { ok: true; client: OAuthClient; stale: boolean }
  | { ok: false; error: string };

/** True when this client_id is a metadata document URL rather than a registered id. */
export function looksLikeCimd(clientId: string): boolean {
  if (clientId.length > MAX_ID_LEN) return false;
  return clientId.startsWith("https://") || (allowInsecure() && clientId.startsWith("http://"));
}

function checkShape(clientId: string): string | null {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return "That client_id isn't a valid URL.";
  }
  if (url.protocol !== "https:" && !(allowInsecure() && url.protocol === "http:")) return "A client_id URL must use https.";
  if (url.username || url.password) return "A client_id URL can't carry a username or password.";
  if (url.hash) return "A client_id URL can't have a fragment.";
  if (url.pathname === "/" || url.pathname === "") return "A client_id URL needs a path, e.g. https://example.com/oauth/client.json.";
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) return "A client_id URL can't point at an IP address.";
  if (clientId !== url.toString()) return "That client_id isn't in its canonical form.";
  return null;
}

/** Rejects every address a public app could not legitimately be served from. */
function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    return false;
  }
  if (v === 6) {
    const low = ip.toLowerCase();
    if (low === "::" || low === "::1") return true;
    if (low.startsWith("::ffff:") || low.startsWith("64:ff9b:") || low.startsWith("2002:")) return true;
    const head = parseInt(low.split(":")[0] || "0", 16);
    if ((head & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((head & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((head & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

async function guardHost(hostname: string): Promise<string | null> {
  const bare = hostname.replace(/^\[|\]$/g, "");
  if (allowInsecure() && isLoopbackHost(hostname)) return null;
  let addresses: { address: string }[];
  try {
    addresses = await lookup(bare, { all: true });
  } catch {
    return "That app's domain could not be looked up.";
  }
  if (!addresses.length) return "That app's domain has no address.";
  // Any private address disqualifies the host: a split-horizon answer must not pass.
  if (addresses.some((a) => isPrivateAddress(a.address))) return "That app's domain resolves to a private address.";
  return null;
}

interface CimdDocument {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  client_uri: string | null;
  ttlMs: number;
}

async function fetchDocument(clientId: string): Promise<{ doc: CimdDocument } | { error: string }> {
  const url = new URL(clientId);
  const hostProblem = await guardHost(url.hostname);
  if (hostProblem) return { error: hostProblem };

  let res: Response;
  try {
    res = await fetch(clientId, {
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
  } catch {
    return { error: "That app's details couldn't be fetched." };
  }
  if (res.status >= 300 && res.status < 400) return { error: "That app's client_id URL redirects, which isn't allowed." };
  if (!res.ok) return { error: `That app's client_id URL returned ${res.status}.` };
  const type = res.headers.get("content-type") ?? "";
  if (!/^application\/(\w+\+)?json\b/.test(type)) return { error: "That app's client_id URL didn't return JSON." };

  const buf = await readCapped(res);
  if (!buf) return { error: "That app's details are too large." };
  let body: unknown;
  try {
    body = JSON.parse(buf);
  } catch {
    return { error: "That app's details aren't valid JSON." };
  }
  if (!body || typeof body !== "object") return { error: "That app's details aren't a JSON object." };
  const d = body as Record<string, unknown>;

  if (d.client_id !== clientId) return { error: "That app's details name a different client_id." };
  const uris = Array.isArray(d.redirect_uris) ? d.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) {
    return { error: "That app lists no usable return address." };
  }
  const methods = Array.isArray(d.token_endpoint_auth_methods_supported)
    ? d.token_endpoint_auth_methods_supported.filter((m): m is string => typeof m === "string")
    : null;
  if (methods && methods.length && !methods.includes("none")) {
    return { error: "That app only signs in with a private key, which this connector doesn't support." };
  }
  const clientUri = typeof d.client_uri === "string" && d.client_uri.startsWith("https://") ? d.client_uri.slice(0, 500) : null;

  return {
    doc: {
      client_id: clientId,
      client_name: cleanName(d.client_name ?? d.client_name_en, new URL(clientId).hostname),
      redirect_uris: uris as string[],
      client_uri: clientUri,
      ttlMs: cacheTtl(res.headers.get("cache-control")),
    },
  };
}

async function readCapped(res: Response): Promise<string | null> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return null;
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function cacheTtl(header: string | null): number {
  const m = header?.match(/max-age\s*=\s*(\d+)/i);
  if (!m) return DEFAULT_TTL_MS;
  return Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, Number(m[1]) * 1000));
}

const CACHE_FIELDS = "id,name,redirect_uris,secret_hash,kind,client_uri,approved_at,metadata_expires_at";

/**
 * Resolves an https client_id to a client row, fetching and caching the
 * metadata document when the cached copy is stale. A re-fetch that fails
 * keeps serving the cached row, flagged stale so the consent page can say
 * the details could not be re-checked.
 */
export async function resolveCimdClient(clientId: string): Promise<CimdResult> {
  const shape = checkShape(clientId);
  if (shape) return { ok: false, error: shape };

  const { data } = await db().from("oauth_clients").select(CACHE_FIELDS).eq("id", clientId).maybeSingle();
  const cached = (data as (OAuthClient & { metadata_expires_at: string | null }) | null) ?? null;
  if (cached && cached.metadata_expires_at && Date.parse(cached.metadata_expires_at) > Date.now()) {
    return { ok: true, client: cached, stale: false };
  }

  const fetched = await fetchDocument(clientId);
  if ("error" in fetched) {
    if (cached) return { ok: true, client: cached, stale: true };
    return { ok: false, error: fetched.error };
  }

  const now = Date.now();
  const values = {
    name: fetched.doc.client_name,
    redirect_uris: fetched.doc.redirect_uris,
    client_uri: fetched.doc.client_uri,
    kind: "cimd" as const,
    metadata_fetched_at: new Date(now).toISOString(),
    metadata_expires_at: new Date(now + fetched.doc.ttlMs).toISOString(),
  };
  if (cached) must(await db().from("oauth_clients").update(values).eq("id", clientId));
  else must(await db().from("oauth_clients").insert({ id: clientId, secret_hash: null, ...values }));

  return {
    ok: true,
    client: { id: clientId, secret_hash: null, approved_at: cached?.approved_at ?? null, ...values },
    stale: false,
  };
}

/**
 * Resolves any client_id: an https metadata document URL, or a row created by
 * dynamic registration or by hand in Settings. The consent page and the
 * decide route both go through here, so they can never disagree.
 */
export async function resolveClient(clientId: unknown): Promise<CimdResult> {
  if (typeof clientId !== "string" || !clientId || clientId.length > MAX_ID_LEN) {
    return { ok: false, error: "This app didn't send a client_id." };
  }
  if (looksLikeCimd(clientId)) return resolveCimdClient(clientId);
  const client = await getClient(clientId);
  if (!client) return { ok: false, error: "This app isn't registered. Remove the connector in the app and add it again." };
  return { ok: true, client, stale: false };
}
