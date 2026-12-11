import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/lib/mcp";
import { ctxForAccount, enterAs } from "@/lib/tenant";
import {
  ACCESS_TTL_S, CORS_HEADERS, guarded, issuer, json, mcpResource, preflight, SCOPE, verifyBearer, wrongHost,
  wrongHostResponse,
} from "@/lib/oauth";

/**
 * The MCP endpoint: Streamable HTTP, stateless, protected by an OAuth bearer
 * token. It never reads a cookie — a browser session alone must not be able
 * to drive the tools.
 *
 * Protocol: the installed SDK negotiates 2025-11-25 (its LATEST_PROTOCOL_VERSION).
 * A client that speaks 2026-07-28 probes with a modern request and falls back
 * to the initialize handshake unless it sees the modern error code -32022;
 * the SDK answers an unknown MCP-Protocol-Version with 400 and -32000, which
 * is exactly the "legacy server" signal.
 * TODO: when a released SDK lists "2026-07-28" in SUPPORTED_PROTOCOL_VERSIONS,
 * bump the dependency and re-run scripts/oauth-mcp-smoke.mjs.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function unauthorized(req: Request): Response {
  const base = issuer(req);
  // The header is the load-bearing part: it is how Claude and ChatGPT find
  // the sign-in flow. Never answer an unauthenticated call with 200.
  return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, 401, {
    "WWW-Authenticate":
      `Bearer error="invalid_token", error_description="Sign in to connect.", ` +
      `resource_metadata="${base}/.well-known/oauth-protected-resource/api/mcp", scope="${SCOPE}"`,
  });
}

async function handle(req: Request): Promise<Response> {
  const expected = wrongHost(req);
  if (expected) return wrongHostResponse(expected);

  // Authenticate first, so an unauthenticated probe of any method still gets
  // the challenge it needs to start the OAuth flow.
  const auth = req.headers.get("authorization");
  const caller = await verifyBearer(auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null);
  if (!caller) return unauthorized(req);
  // Every tool runs as the account that approved this app, and only while that
  // account may use Yearlong (a canceled registration closes its connectors too).
  const user = await ctxForAccount(caller.userId);
  if (!user) return unauthorized(req);
  enterAs(user);

  /*
   * POST only. With sessionIdGenerator: undefined and enableJsonResponse,
   * a GET carrying Accept: text/event-stream makes the transport return an
   * endless SSE stream, which this route would tear down the moment
   * handleRequest resolves — and a stateless server has nothing to push.
   * The 2025-11-25 transport spec says a server offering no SSE stream at
   * the endpoint MUST answer 405.
   */
  if (req.method !== "POST") {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Use POST for MCP requests." } }, 405, {
      Allow: "POST, OPTIONS",
    });
  }

  const base = issuer(req);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = buildMcpServer(caller);
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req, {
      authInfo: {
        token: "",
        clientId: caller.id,
        scopes: caller.scopes,
        expiresAt: caller.expiresAt ?? Math.floor(Date.now() / 1000) + ACCESS_TTL_S,
        resource: new URL(mcpResource(base)),
      },
    });
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
    headers.set("Cache-Control", "no-store");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } finally {
    // JSON responses are complete once handleRequest returns.
    await server.close();
  }
}

const route = (req: Request) => guarded(() => handle(req));

export const POST = route;
export const GET = route;
export const DELETE = route;
export const PUT = route;
export const PATCH = route;

export const OPTIONS = preflight;
