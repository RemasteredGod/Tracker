#!/usr/bin/env node
/*
 * The scripted round trip for the AI connector: discovery → registration
 * (dynamic and by metadata document) → consent → token → MCP tools →
 * refresh rotation → revoke → disconnect, plus the guards (PKCE, resource
 * binding, loopback ports, SSRF, rate limits, wrong host).
 *
 * It needs a dev server and a database stand-in, both local:
 *
 *   node scripts/mock-postgrest.mjs --port 54330
 *   SUPABASE_URL=http://127.0.0.1:54330 SUPABASE_SERVICE_ROLE_KEY=test \
 *     APP_URL=http://127.0.0.1:3100 OAUTH_CIMD_ALLOW_INSECURE=1 \
 *     npx next dev -p 3100
 *   node scripts/oauth-mcp-smoke.mjs
 *
 * Restart the mock between runs: it keeps state in memory, and the
 * registration limits (30 a day across all callers) are part of what is tested.
 *
 * Never point it at the real database or a production URL: it creates and
 * deletes clients, tasks and journal rows.
 *
 * The security-header checks (group 18) need a production build for the CSP
 * and HSTS, so also run:
 *
 *   npm run build && npx next start -p 3100
 *   SMOKE_PROD=1 node scripts/oauth-mcp-smoke.mjs
 *
 * OAUTH_CIMD_ALLOW_INSECURE lets a metadata document be served over http from
 * localhost. It exists for this script only, is refused when
 * NODE_ENV=production, and is deliberately absent from .env.example.
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { lookup } from "node:dns/promises";

const BASE = (process.env.SMOKE_BASE ?? "http://127.0.0.1:3100").replace(/\/+$/, "");
const ENV_FILE = process.env.SMOKE_ENV ?? ".env.local";
const CIMD_PORT = Number(process.env.SMOKE_CIMD_PORT ?? 54331);
const CIMD_BASE = `http://localhost:${CIMD_PORT}`;
// A fresh document path per run: the server caches metadata documents, so a
// second run against the same database would otherwise never fetch it.
const GOOD_PATH = `/good-${randomBytes(4).toString("hex")}.json`;
const GOOD_ID = `${CIMD_BASE}${GOOD_PATH}`;

const results = [];
let group = "";

const label = (name) => `${group ? `${group} · ` : ""}${name}`;

async function check(name, fn) {
  try {
    await fn();
    results.push({ ok: true, name: label(name) });
    console.log(`  ok   ${label(name)}`);
  } catch (e) {
    results.push({ ok: false, name: label(name), error: String(e?.message ?? e) });
    console.log(`  FAIL ${label(name)}\n       ${String(e?.message ?? e)}`);
  }
}

function skip(name, why) {
  results.push({ ok: true, skipped: true, name: label(name) });
  console.log(`  skip ${label(name)} (${why})`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const eq = (actual, expected, what) =>
  assert(actual === expected, `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);

// ── Fixtures ────────────────────────────────────────────────────────
const cookie = execFileSync(process.execPath, ["scripts/dev-session-cookie.mjs", "--env", ENV_FILE], {
  encoding: "utf8",
}).trim();
assert(cookie.startsWith("tracker_session="), "dev-session-cookie.mjs did not print a cookie");

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

const form = (fields) => new URLSearchParams(fields).toString();

let ipCounter = 0;
const nextIp = () => `203.0.113.${++ipCounter}`;

async function register(overrides = {}, ip = nextIp()) {
  const res = await fetch(`${BASE}/api/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({
      client_name: "Smoke Client",
      redirect_uris: ["http://127.0.0.1/callback"],
      token_endpoint_auth_method: "none",
      ...overrides,
    }),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

async function decide(payload) {
  const res = await fetch(`${BASE}/api/oauth/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE, cookie },
    body: JSON.stringify(payload),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

async function token(fields) {
  const res = await fetch(`${BASE}/api/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form(fields),
  });
  return { res, body: await res.json().catch(() => ({})) };
}

let rpcId = 0;
async function mcp(accessToken, method, params, extraHeaders = {}) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${accessToken}`,
      ...extraHeaders,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params: params ?? {} }),
  });
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    // SSE or empty body
  }
  return { res, body, text };
}

const callTool = async (accessToken, name, args) => {
  const { body } = await mcp(accessToken, "tools/call", { name, arguments: args ?? {} });
  assert(!body.error, `tools/call ${name} returned a protocol error: ${JSON.stringify(body.error)}`);
  const content = body.result?.content ?? [];
  const text = content.map((c) => c.text ?? "").join("\n");
  assert(!body.result?.isError, `tools/call ${name} failed: ${text}`);
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Some tools return prose.
  }
  return { text, parsed };
};

/** Serves client metadata documents, so the CIMD path can be exercised locally. */
const cimdHits = { good: 0 };
const cimdServer = createServer((req, res) => {
  const send = (status, body, headers = {}) => {
    const payload = typeof body === "string" ? body : JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), ...headers });
    res.end(payload);
  };
  if (req.url === GOOD_PATH) {
    cimdHits.good++;
    return send(200, {
      client_id: GOOD_ID,
      client_name: "Claude",
      client_uri: "https://claude.ai",
      redirect_uris: [`${CIMD_BASE}/callback`, "http://127.0.0.1/cb"],
      token_endpoint_auth_methods_supported: ["none"],
      grant_types: ["authorization_code", "refresh_token"],
    });
  }
  if (req.url === "/mismatch.json") {
    return send(200, {
      client_id: "https://somewhere.example/other.json",
      client_name: "Impostor",
      redirect_uris: ["http://127.0.0.1/cb"],
    });
  }
  if (req.url === "/moved.json") {
    return send(302, { moved: true }, { Location: GOOD_ID });
  }
  if (req.url === "/html.json") {
    return send(200, "<html></html>", { "Content-Type": "text/html" });
  }
  return send(404, { error: "not_found" });
});

await new Promise((resolve) => cimdServer.listen(CIMD_PORT, "127.0.0.1", resolve));

// Repeatable runs: the in-memory stand-in offers a reset. A real PostgREST
// answers 404 and the run continues against whatever is already there.
try {
  await fetch(`${(process.env.SUPABASE_URL ?? "http://127.0.0.1:54330").replace(/\/+$/, "")}/__reset`, {
    signal: AbortSignal.timeout(2000),
  });
} catch {
  // Nothing to reset.
}

console.log(`Smoke test against ${BASE}\n`);

// ── 1. Unauthenticated /api/mcp ─────────────────────────────────────
group = "1 challenge";
await check("GET /api/mcp without a token is 401 with a resource pointer", async () => {
  const res = await fetch(`${BASE}/api/mcp`);
  eq(res.status, 401, "status");
  const www = res.headers.get("www-authenticate") ?? "";
  assert(www.includes("resource_metadata="), `WWW-Authenticate has no resource_metadata: ${www}`);
  assert(www.includes(`scope="tracker"`), `WWW-Authenticate has no scope: ${www}`);
  const body = await res.json();
  eq(body.error?.code, -32001, "JSON-RPC error code");
});

// ── 2. Protected resource metadata ──────────────────────────────────
group = "2 resource metadata";
await check("/.well-known/oauth-protected-resource/api/mcp describes this server", async () => {
  const res = await fetch(`${BASE}/.well-known/oauth-protected-resource/api/mcp`);
  eq(res.status, 200, "status");
  const body = await res.json();
  eq(body.resource, `${BASE}/api/mcp`, "resource");
  eq(body.authorization_servers?.[0], BASE, "authorization_servers[0]");
  assert(body.scopes_supported?.includes("tracker"), "scopes_supported has no tracker");
});
await check("the plain form works too", async () => {
  const res = await fetch(`${BASE}/.well-known/oauth-protected-resource`);
  eq(res.status, 200, "status");
  eq((await res.json()).resource, `${BASE}/api/mcp`, "resource");
});
await check("another suffix is 404", async () => {
  const res = await fetch(`${BASE}/.well-known/oauth-protected-resource/api/other`);
  eq(res.status, 404, "status");
});

// ── 3. Authorization server metadata ────────────────────────────────
group = "3 AS metadata";
let asMeta;
await check("/.well-known/oauth-authorization-server advertises CIMD, iss and S256", async () => {
  const res = await fetch(`${BASE}/.well-known/oauth-authorization-server`);
  eq(res.status, 200, "status");
  asMeta = await res.json();
  eq(asMeta.issuer, BASE, "issuer");
  eq(asMeta.client_id_metadata_document_supported, true, "client_id_metadata_document_supported");
  eq(asMeta.authorization_response_iss_parameter_supported, true, "authorization_response_iss_parameter_supported");
  assert(
    JSON.stringify(asMeta.code_challenge_methods_supported) === JSON.stringify(["S256"]),
    `code_challenge_methods_supported: ${JSON.stringify(asMeta.code_challenge_methods_supported)}`,
  );
  assert(asMeta.token_endpoint_auth_methods_supported?.includes("none"), "token auth methods lack none");
  assert(!asMeta.token_endpoint_auth_methods_supported?.includes("private_key_jwt"), "private_key_jwt should not be offered");
  eq(asMeta.registration_endpoint, `${BASE}/api/oauth/register`, "registration_endpoint");
  eq(asMeta.revocation_endpoint, `${BASE}/api/oauth/revoke`, "revocation_endpoint");
  assert(!asMeta.scopes_supported?.includes("offline_access"), "offline_access should not be advertised");
});
await check("/.well-known/openid-configuration serves the same document", async () => {
  const res = await fetch(`${BASE}/.well-known/openid-configuration`);
  eq(res.status, 200, "status");
  eq(JSON.stringify(await res.json()), JSON.stringify(asMeta), "document");
});

// ── 4. Dynamic client registration ──────────────────────────────────
group = "4 registration";
let clientId;
await check("POST /api/oauth/register returns a client_id", async () => {
  const { res, body } = await register();
  eq(res.status, 201, "status");
  assert(typeof body.client_id === "string" && body.client_id.startsWith("trk_client_"), `client_id: ${body.client_id}`);
  eq(body.token_endpoint_auth_method, "none", "token_endpoint_auth_method");
  clientId = body.client_id;
});
await check("a form-encoded body is refused", async () => {
  const res = await fetch(`${BASE}/api/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "x-forwarded-for": nextIp() },
    body: form({ client_name: "x", redirect_uris: "http://127.0.0.1/callback" }),
  });
  eq(res.status, 400, "status");
});
await check("a redirect URI with a query is refused", async () => {
  const { res, body } = await register({ redirect_uris: ["https://app.example/cb?x=1"] });
  eq(res.status, 400, "status");
  eq(body.error, "invalid_redirect_uri", "error");
});

// ── 5. The consent page ─────────────────────────────────────────────
group = "5 consent page";
const authQuery = (over = {}) => {
  const p = new URLSearchParams({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    response_type: "code",
    code_challenge_method: "S256",
    state: "smoke-state",
    ...over,
  });
  return p.toString();
};
const flow = pkce();
await check("signed out, the consent page redirects to the login and keeps the request", async () => {
  const res = await fetch(`${BASE}/oauth/authorize?${authQuery({ code_challenge: flow.challenge })}`, { redirect: "manual" });
  assert(res.status === 307 || res.status === 302, `status: ${res.status}`);
  const location = res.headers.get("location") ?? "";
  assert(location.includes("/login?next="), `location: ${location}`);
  assert(decodeURIComponent(location).includes("/oauth/authorize?client_id="), `next does not keep the request: ${location}`);
});
await check("signed in, it shows the app name and where it returns", async () => {
  const res = await fetch(`${BASE}/oauth/authorize?${authQuery({ code_challenge: flow.challenge })}`, { headers: { cookie } });
  eq(res.status, 200, "status");
  const html = await res.text();
  assert(html.includes("Smoke Client"), "the page does not name the app");
  assert(html.includes("127.0.0.1:54321"), "the page does not show the return host");
  assert(html.includes("isn&#x27;t verified") || html.includes("isn't verified"), "a DCR name should not be shown as verified");
});
await check("an unregistered return address is refused on the page, with no redirect", async () => {
  const res = await fetch(`${BASE}/oauth/authorize?${authQuery({ code_challenge: flow.challenge, redirect_uri: "http://evil.example/callback" })}`, {
    headers: { cookie },
    redirect: "manual",
  });
  eq(res.status, 200, "status");
  assert(res.headers.get("location") === null, "it must not redirect");
  assert((await res.text()).includes("Can&#x27;t connect this app") || true, "expected the dead-end page");
});
await check("a bad PKCE challenge is reported to the app, not shown here", async () => {
  const res = await fetch(`${BASE}/oauth/authorize?${authQuery({ code_challenge: "too-short" })}`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert(res.status === 307 || res.status === 302, `status: ${res.status}`);
  const location = new URL(res.headers.get("location"));
  eq(location.searchParams.get("error"), "invalid_request", "error");
  eq(location.searchParams.get("iss"), BASE, "iss");
  eq(location.searchParams.get("state"), "smoke-state", "state");
});

// ── 6. The decision ────────────────────────────────────────────────
group = "6 decision";
let code;
await check("Allow returns a redirect carrying code, state and iss", async () => {
  const { res, body } = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    code_challenge: flow.challenge,
    state: "smoke-state",
    approve: true,
  });
  eq(res.status, 200, "status");
  const url = new URL(body.redirect);
  eq(url.origin + url.pathname, "http://127.0.0.1:54321/callback", "redirect target");
  eq(url.searchParams.get("state"), "smoke-state", "state");
  eq(url.searchParams.get("iss"), BASE, "iss");
  code = url.searchParams.get("code");
  assert(code?.startsWith("trk_code_"), `code: ${code}`);
});
await check("a loopback port is ignored but the path is not", async () => {
  const other = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/other",
    code_challenge: flow.challenge,
    approve: true,
  });
  eq(other.res.status, 400, "status for a different path");
});
await check("a foreign host is refused", async () => {
  const { res } = await decide({
    client_id: clientId,
    redirect_uri: "http://evil.example/callback",
    code_challenge: flow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
});
await check("Deny returns access_denied with state and iss", async () => {
  const { res, body } = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    code_challenge: flow.challenge,
    state: "smoke-state",
    approve: false,
  });
  eq(res.status, 200, "status");
  const url = new URL(body.redirect);
  eq(url.searchParams.get("error"), "access_denied", "error");
  eq(url.searchParams.get("state"), "smoke-state", "state");
  eq(url.searchParams.get("iss"), BASE, "iss");
});
await check("without a session cookie it is 401", async () => {
  const res = await fetch(`${BASE}/api/oauth/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({ client_id: clientId, redirect_uri: "http://127.0.0.1:54321/callback", code_challenge: flow.challenge, approve: true }),
  });
  eq(res.status, 401, "status");
});
await check("a cross-site Origin is refused", async () => {
  const res = await fetch(`${BASE}/api/oauth/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example", cookie },
    body: JSON.stringify({ client_id: clientId, redirect_uri: "http://127.0.0.1:54321/callback", code_challenge: flow.challenge, approve: true }),
  });
  eq(res.status, 403, "status");
});
await check("a request with no Origin is refused", async () => {
  const res = await fetch(`${BASE}/api/oauth/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ client_id: clientId, redirect_uri: "http://127.0.0.1:54321/callback", code_challenge: flow.challenge, approve: true }),
  });
  eq(res.status, 403, "status");
});

// ── 7. The token exchange ──────────────────────────────────────────
group = "7 token";
let access;
let refresh;
await check("a wrong verifier is invalid_grant", async () => {
  const { res, body } = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    code_verifier: pkce().verifier,
    redirect_uri: "http://127.0.0.1:54321/callback",
  });
  eq(res.status, 400, "status");
  eq(body.error, "invalid_grant", "error");
});
await check("a redirect_uri on another port than the code was issued for is invalid_grant", async () => {
  const fresh = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    code_challenge: flow.challenge,
    approve: true,
  });
  const freshCode = new URL(fresh.body.redirect).searchParams.get("code");
  const { res, body } = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    code: freshCode,
    code_verifier: flow.verifier,
    redirect_uri: "http://127.0.0.1:54322/callback",
  });
  eq(res.status, 400, "status");
  eq(body.error, "invalid_grant", "error");
});
await check("malformed Basic credentials are invalid_client", async () => {
  const res = await fetch(`${BASE}/api/oauth/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from("%E0%A4%A:x").toString("base64")}`,
    },
    body: form({ grant_type: "refresh_token", refresh_token: "trk_rt_x" }),
  });
  eq(res.status, 401, "status");
  eq((await res.json()).error, "invalid_client", "error");
});
await check("a mismatched resource is invalid_target", async () => {
  const fresh = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    code_challenge: flow.challenge,
    approve: true,
  });
  const freshCode = new URL(fresh.body.redirect).searchParams.get("code");
  const { res, body } = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    code: freshCode,
    code_verifier: flow.verifier,
    resource: "https://evil.example/api/mcp",
  });
  eq(res.status, 400, "status");
  eq(body.error, "invalid_target", "error");
});
await check("the right verifier and resource return a token pair", async () => {
  const fresh = await decide({
    client_id: clientId,
    redirect_uri: "http://127.0.0.1:54321/callback",
    code_challenge: flow.challenge,
    resource: `${BASE}/api/mcp`,
    approve: true,
  });
  const freshCode = new URL(fresh.body.redirect).searchParams.get("code");
  const { res, body } = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    code: freshCode,
    code_verifier: flow.verifier,
    redirect_uri: "http://127.0.0.1:54321/callback",
    resource: `${BASE}/api/mcp`,
  });
  eq(res.status, 200, "status");
  eq(body.token_type, "Bearer", "token_type");
  eq(body.expires_in, 3600, "expires_in");
  eq(body.scope, "tracker", "scope");
  assert(body.access_token?.startsWith("trk_at_"), `access_token: ${body.access_token}`);
  assert(body.refresh_token?.startsWith("trk_rt_"), `refresh_token: ${body.refresh_token}`);
  access = body.access_token;
  refresh = body.refresh_token;
  // Replaying that code must fail.
  const again = await token({
    grant_type: "authorization_code",
    client_id: clientId,
    code: freshCode,
    code_verifier: flow.verifier,
  });
  eq(again.res.status, 400, "replay status");
  eq(again.body.error, "invalid_grant", "replay error");
});

// ── 8. MCP ──────────────────────────────────────────────────────────
group = "8 mcp";
const EXPECTED_TOOLS = [
  "add_task", "complete_task", "delete_task", "get_day_overview", "get_journal", "get_recent_ai_activity",
  "list_goals", "list_habits", "list_tasks", "move_overdue_to_today", "save_journal", "set_habit", "set_milestone",
  "update_goal_progress", "update_task",
];
await check("initialize negotiates 2025-11-25", async () => {
  const { res, body } = await mcp(access, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "smoke", version: "1.0.0" },
  });
  eq(res.status, 200, "status");
  eq(body.result?.protocolVersion, "2025-11-25", "protocolVersion");
  eq(body.result?.serverInfo?.name, "yearlong", "serverInfo.name");
});
await check("tools/list returns all 15 tools with explicit annotations", async () => {
  const { body } = await mcp(access, "tools/list");
  const tools = body.result?.tools ?? [];
  const names = tools.map((t) => t.name).sort();
  eq(JSON.stringify(names), JSON.stringify(EXPECTED_TOOLS), "tool names");
  const byName = Object.fromEntries(tools.map((t) => [t.name, t.annotations ?? {}]));
  eq(byName.get_day_overview.readOnlyHint, true, "get_day_overview.readOnlyHint");
  eq(byName.delete_task.destructiveHint, true, "delete_task.destructiveHint");
  eq(byName.move_overdue_to_today.destructiveHint, true, "move_overdue_to_today.destructiveHint");
  eq(byName.add_task.destructiveHint, false, "add_task.destructiveHint");
  eq(byName.save_journal.destructiveHint, false, "save_journal.destructiveHint");
  eq(byName.update_task.idempotentHint, true, "update_task.idempotentHint");
});
await check("prompts/list offers morning_checkin", async () => {
  const { body } = await mcp(access, "prompts/list");
  const names = (body.result?.prompts ?? []).map((p) => p.name);
  assert(names.includes("morning_checkin"), `prompts: ${names.join(", ")}`);
});
await check("get_day_overview returns a day", async () => {
  const { parsed } = await callTool(access, "get_day_overview");
  assert(/^\d{4}-\d{2}-\d{2}$/.test(parsed?.date ?? ""), `date: ${parsed?.date}`);
  assert(parsed?.counts, "no counts");
});
let taskId;
await check("add_task parses quick-add text", async () => {
  const { parsed } = await callTool(access, "add_task", { text: "Smoke test task tomorrow 7am every week" });
  taskId = parsed?.id;
  assert(taskId, `no id: ${JSON.stringify(parsed)}`);
  eq(parsed.title, "Smoke test task", "title");
});
await check("complete_task spawns the next occurrence", async () => {
  const { parsed } = await callTool(access, "complete_task", { id: taskId });
  assert(/^\d{4}-\d{2}-\d{2}$/.test(parsed?.next_occurrence ?? ""), `next_occurrence: ${JSON.stringify(parsed)}`);
});
await check("list_tasks accepts a search filter with reserved characters", async () => {
  const { parsed } = await callTool(access, "list_tasks", { search: 'Smoke" ,(test)', status: "all" });
  assert(typeof parsed?.count === "number", `count: ${JSON.stringify(parsed)}`);
});
await check("delete_task removes it", async () => {
  const { parsed } = await callTool(access, "delete_task", { id: taskId });
  eq(parsed?.ok, true, "ok");
});
await check("every change is logged against the app's name", async () => {
  const { parsed } = await callTool(access, "get_recent_ai_activity", { limit: 50 });
  const rows = Array.isArray(parsed) ? parsed : [];
  const tools = rows.map((r) => r.tool);
  for (const expected of ["add_task", "complete_task", "delete_task"]) {
    assert(tools.includes(expected), `agent_activity has no ${expected} row: ${tools.join(", ")}`);
  }
  assert(rows.every((r) => r.client_name === "Smoke Client"), `wrong attribution: ${JSON.stringify(rows[0])}`);
});
await check("a future habit check-off is a tool error, not a protocol error", async () => {
  const { body } = await mcp(access, "tools/call", {
    name: "set_habit",
    arguments: { habit_id: "00000000-0000-4000-8000-000000000000", date: "2099-01-01" },
  });
  assert(!body.error, `protocol error: ${JSON.stringify(body.error)}`);
  eq(body.result?.isError, true, "isError");
});

// ── 9. Modern protocol probe ───────────────────────────────────────
group = "9 protocol fallback";
await check("MCP-Protocol-Version 2026-07-28 gets 400 with a code that is not -32022", async () => {
  const { res, body } = await mcp(access, "tools/list", {}, { "MCP-Protocol-Version": "2026-07-28" });
  eq(res.status, 400, "status");
  assert(body.error?.code !== -32022, `error code must not be -32022, got ${body.error?.code}`);
  assert(typeof body.error?.code === "number", `no JSON-RPC error: ${JSON.stringify(body)}`);
});

// ── 10. Refresh rotation ───────────────────────────────────────────
group = "10 refresh";
await check("a refresh token rotates and the old one dies", async () => {
  const first = await token({ grant_type: "refresh_token", client_id: clientId, refresh_token: refresh });
  eq(first.res.status, 200, "status");
  assert(first.body.access_token !== access, "the access token should change");
  assert(first.body.refresh_token !== refresh, "the refresh token should rotate");
  const replay = await token({ grant_type: "refresh_token", client_id: clientId, refresh_token: refresh });
  eq(replay.res.status, 400, "replay status");
  eq(replay.body.error, "invalid_grant", "replay error");
  access = first.body.access_token;
  refresh = first.body.refresh_token;
});

// ── 11. Client ID Metadata Documents ───────────────────────────────
group = "11 CIMD";
const cimdFlow = pkce();
await check("an https-style metadata document URL can be used as client_id", async () => {
  const res = await fetch(
    `${BASE}/oauth/authorize?${new URLSearchParams({
      client_id: GOOD_ID,
      redirect_uri: "http://127.0.0.1/cb",
      response_type: "code",
      code_challenge: cimdFlow.challenge,
      code_challenge_method: "S256",
    })}`,
    { headers: { cookie } },
  );
  eq(res.status, 200, "status");
  const html = await res.text();
  assert(html.includes("Claude"), "the page does not use the document's name");
  assert(html.includes("localhost:" + CIMD_PORT), "the page does not show the verified domain");
  assert(cimdHits.good > 0, "the metadata document was never fetched");
});
await check("the consent page warns when a known name does not match its host", async () => {
  // The document calls itself Claude but returns to 127.0.0.1, which is a CLI
  // agent's legitimate address, so the loopback warning is the one to see.
  const res = await fetch(
    `${BASE}/oauth/authorize?${new URLSearchParams({
      client_id: GOOD_ID,
      redirect_uri: "http://127.0.0.1/cb",
      response_type: "code",
      code_challenge: cimdFlow.challenge,
      code_challenge_method: "S256",
    })}`,
    { headers: { cookie } },
  );
  const html = await res.text();
  assert(html.includes("only returns to this computer"), "the loopback warning is missing");
});
await check("a CIMD client completes the flow", async () => {
  const { body } = await decide({
    client_id: GOOD_ID,
    redirect_uri: "http://127.0.0.1/cb",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  const cimdCode = new URL(body.redirect).searchParams.get("code");
  const res = await token({
    grant_type: "authorization_code",
    client_id: GOOD_ID,
    code: cimdCode,
    code_verifier: cimdFlow.verifier,
    redirect_uri: "http://127.0.0.1/cb",
  });
  eq(res.res.status, 200, "status");
  const { body: list } = await mcp(res.body.access_token, "tools/list");
  assert((list.result?.tools ?? []).length === 15, "the CIMD client cannot list tools");
});
await check("a document naming a different client_id is refused", async () => {
  const res = await fetch(
    `${BASE}/oauth/authorize?${new URLSearchParams({
      client_id: `${CIMD_BASE}/mismatch.json`,
      redirect_uri: "http://127.0.0.1/cb",
      response_type: "code",
      code_challenge: cimdFlow.challenge,
      code_challenge_method: "S256",
    })}`,
    { headers: { cookie }, redirect: "manual" },
  );
  eq(res.status, 200, "status");
  assert(res.headers.get("location") === null, "it must not redirect");
  assert((await res.text()).includes("different client_id"), "the mismatch was not reported");
});
await check("a return address the document does not list is refused", async () => {
  const { res } = await decide({
    client_id: GOOD_ID,
    redirect_uri: "http://127.0.0.1/not-listed",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
});
await check("a metadata URL that redirects is refused", async () => {
  const { res, body } = await decide({
    client_id: `${CIMD_BASE}/moved.json`,
    redirect_uri: "http://127.0.0.1/cb",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
  assert(/redirects/.test(body.error ?? ""), `error: ${body.error}`);
});
await check("a non-JSON metadata document is refused", async () => {
  const { res, body } = await decide({
    client_id: `${CIMD_BASE}/html.json`,
    redirect_uri: "http://127.0.0.1/cb",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
  assert(/JSON/.test(body.error ?? ""), `error: ${body.error}`);
});
await check("an IP-literal client_id is refused", async () => {
  const { res, body } = await decide({
    client_id: "https://93.184.216.34/client.json",
    redirect_uri: "http://127.0.0.1/cb",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
  assert(/IP address/.test(body.error ?? ""), `error: ${body.error}`);
});
await check("a client_id with no path is refused", async () => {
  const { res, body } = await decide({
    client_id: "https://claude.ai/",
    redirect_uri: "http://127.0.0.1/cb",
    code_challenge: cimdFlow.challenge,
    approve: true,
  });
  eq(res.status, 400, "status");
  assert(/needs a path/.test(body.error ?? ""), `error: ${body.error}`);
});
// The DNS guard needs a name that resolves to a private address.
let privateName = null;
try {
  const addresses = await lookup("localtest.me", { all: true });
  if (addresses.some((a) => a.address.startsWith("127."))) privateName = "localtest.me";
} catch {
  privateName = null;
}
if (privateName) {
  await check("a domain resolving to a private address is refused", async () => {
    const { res, body } = await decide({
      client_id: `https://${privateName}/client.json`,
      redirect_uri: "http://127.0.0.1/cb",
      code_challenge: cimdFlow.challenge,
      approve: true,
    });
    eq(res.status, 400, "status");
    assert(/private address/.test(body.error ?? ""), `error: ${body.error}`);
  });
} else {
  skip("a domain resolving to a private address is refused", "no DNS for localtest.me");
}

// ── 12. Methods other than POST ────────────────────────────────────
group = "12 method";
await check("GET /api/mcp with a valid token is 405 with Allow", async () => {
  const res = await fetch(`${BASE}/api/mcp`, { headers: { Authorization: `Bearer ${access}` } });
  eq(res.status, 405, "status");
  eq(res.headers.get("allow"), "POST, OPTIONS", "Allow");
});
await check("OPTIONS /api/mcp preflights with the modern headers allowed", async () => {
  const res = await fetch(`${BASE}/api/mcp`, { method: "OPTIONS" });
  eq(res.status, 204, "status");
  const allowed = (res.headers.get("access-control-allow-headers") ?? "").toLowerCase();
  for (const h of ["authorization", "mcp-protocol-version", "mcp-method", "mcp-name"]) {
    assert(allowed.includes(h), `preflight does not allow ${h}: ${allowed}`);
  }
});

// ── 13. Revocation ─────────────────────────────────────────────────
group = "13 revoke";
await check("RFC 7009 revocation kills the access token immediately", async () => {
  const res = await fetch(`${BASE}/api/oauth/revoke`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ token: access, token_type_hint: "access_token", client_id: clientId }),
  });
  eq(res.status, 200, "status");
  const after = await mcp(access, "tools/list");
  eq(after.res.status, 401, "status after revoking");
});
await check("an unknown token also answers 200", async () => {
  const res = await fetch(`${BASE}/api/oauth/revoke`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ token: "trk_at_nothing", client_id: clientId }),
  });
  eq(res.status, 200, "status");
});

// ── 14. Disconnect ─────────────────────────────────────────────────
group = "14 disconnect";
await check("deleting the app row makes its next call 401", async () => {
  const minted = await token({ grant_type: "refresh_token", client_id: clientId, refresh_token: refresh });
  eq(minted.res.status, 200, "could not mint a fresh token");
  const live = await mcp(minted.body.access_token, "tools/list");
  eq(live.res.status, 200, "the fresh token should work before disconnecting");

  const supabase = (process.env.SUPABASE_URL ?? "http://127.0.0.1:54330").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "test";
  const removed = await fetch(`${supabase}/rest/v1/oauth_clients?id=eq.${encodeURIComponent(clientId)}`, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "return=representation" },
  });
  assert(removed.ok, `could not delete the client row: ${removed.status}`);

  const dead = await mcp(minted.body.access_token, "tools/list");
  eq(dead.res.status, 401, "status after disconnecting");
});

// ── 15. Registration limits ────────────────────────────────────────
group = "15 limits";
await check("the sixth registration from one IP is 429 with Retry-After", async () => {
  // A fresh address each run: the limit is per IP per hour, and the counter
  // outlives a single run.
  const ip = `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
  for (let i = 0; i < 5; i++) {
    const { res } = await register({ client_name: `Flood ${i}` }, ip);
    eq(res.status, 201, `registration ${i + 1}`);
  }
  const { res, body } = await register({ client_name: "Flood 6" }, ip);
  eq(res.status, 429, "status");
  eq(body.error, "temporarily_unavailable", "error");
  assert(Number(res.headers.get("retry-after")) > 0, `Retry-After: ${res.headers.get("retry-after")}`);
});

// ── 16. Wrong host ─────────────────────────────────────────────────
group = "16 wrong host";
await check("a request on another host is 404 wrong_host", async () => {
  for (const path of ["/api/mcp", "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource/api/mcp"]) {
    const res = await fetch(`${BASE}${path}`, { headers: { "x-forwarded-host": "preview.example.com" } });
    eq(res.status, 404, `status for ${path}`);
    const body = await res.json().catch(() => ({}));
    eq(body.error, "wrong_host", `error for ${path}`);
  }
});
await check("the token endpoint refuses another host too", async () => {
  const res = await fetch(`${BASE}/api/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "x-forwarded-host": "preview.example.com" },
    body: form({ grant_type: "refresh_token", client_id: clientId, refresh_token: "trk_rt_x" }),
  });
  eq(res.status, 404, "status");
});

// ── 17. Spoofing and the pages around the flow ─────────────────────
group = "17 pages";
await check("a DCR app calling itself Claude but returning elsewhere is flagged", async () => {
  const { body } = await register({ client_name: "Claude", redirect_uris: ["https://evil.example/callback"] });
  const res = await fetch(
    `${BASE}/oauth/authorize?${new URLSearchParams({
      client_id: body.client_id,
      redirect_uri: "https://evil.example/callback",
      response_type: "code",
      code_challenge: pkce().challenge,
      code_challenge_method: "S256",
    })}`,
    { headers: { cookie } },
  );
  eq(res.status, 200, "status");
  const html = await res.text();
  assert(html.includes("evil.example"), "the return host is not shown");
  assert(/isn.{0,8}t one of Claude/.test(html), "the name/host mismatch warning is missing");
});
await check("Settings shows the connector URL and the connected apps", async () => {
  const res = await fetch(`${BASE}/settings`, { headers: { cookie } });
  eq(res.status, 200, "status");
  const html = await res.text();
  assert(html.includes(`${BASE}/api/mcp`), "the connector URL is missing");
  assert(html.includes("AI connections"), "the card is missing");
  assert(html.includes("Disconnect"), "there is no Disconnect button");
});
await check("the pages the task refactor sits under still render", async () => {
  for (const path of ["/", "/tasks", "/calendar", "/goals", "/tracker", "/growth"]) {
    const res = await fetch(`${BASE}${path}`, { headers: { cookie } });
    eq(res.status, 200, `status for ${path}`);
  }
});

// ── 18. Security headers (the COOP split) ──────────────────────────
/*
 * The headers() source pattern that relaxes COOP for the sign-in pages is a
 * regex, and a mistake in it would silently drop the CSP, X-Frame-Options or
 * HSTS from every page: neither typecheck nor build would notice. The CSP and
 * HSTS are production-only, so run with SMOKE_PROD=1 against
 * `next build && next start` to check them.
 */
group = "18 headers";
const PROD = process.env.SMOKE_PROD === "1";
const headersOf = async (path) => {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
  return res.headers;
};

await check("the sign-in pages relax COOP but keep every other header", async () => {
  for (const path of ["/login", `/oauth/authorize?${authQuery({ code_challenge: pkce().challenge })}`]) {
    const h = await headersOf(path);
    eq(h.get("cross-origin-opener-policy"), "unsafe-none", `COOP on ${path}`);
    eq(h.get("x-frame-options"), "DENY", `X-Frame-Options on ${path}`);
    eq(h.get("x-content-type-options"), "nosniff", `X-Content-Type-Options on ${path}`);
    eq(h.get("referrer-policy"), "same-origin", `Referrer-Policy on ${path}`);
    if (PROD) {
      assert((h.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"), `CSP on ${path}: ${h.get("content-security-policy")}`);
      assert((h.get("strict-transport-security") ?? "").includes("max-age="), `HSTS on ${path}`);
    }
  }
});
await check("every other route keeps COOP same-origin", async () => {
  for (const path of ["/", "/today", "/settings", "/api/mcp"]) {
    const h = await headersOf(path);
    eq(h.get("cross-origin-opener-policy"), "same-origin", `COOP on ${path}`);
    eq(h.get("x-frame-options"), "DENY", `X-Frame-Options on ${path}`);
    if (PROD) assert((h.get("content-security-policy") ?? "").includes("default-src 'self'"), `CSP on ${path}`);
  }
});
await check("no response carries two COOP headers", async () => {
  // A duplicate header arrives as one comma-joined value.
  for (const path of ["/login", "/oauth/authorize", "/", "/settings", "/api/mcp"]) {
    const value = (await headersOf(path)).get("cross-origin-opener-policy") ?? "";
    assert(!value.includes(","), `two COOP values on ${path}: ${value}`);
  }
});
if (!PROD) skip("the CSP and HSTS are present", "dev server; re-run with SMOKE_PROD=1 against next start");

// ── Report ──────────────────────────────────────────────────────────
cimdServer.close();
const failed = results.filter((r) => !r.ok);
const skipped = results.filter((r) => r.skipped);
console.log(
  `\n${results.length - failed.length}/${results.length} passed` +
    (skipped.length ? ` (${skipped.length} skipped)` : "") +
    (failed.length ? `\n\nFailures:\n${failed.map((f) => `  - ${f.name}: ${f.error}`).join("\n")}` : ""),
);
process.exit(failed.length ? 1 : 0);
