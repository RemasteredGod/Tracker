import { issuer, json, mcpResource, preflight, SCOPES, wrongHost, wrongHostResponse } from "@/lib/oauth";

/*
 * Protected resource metadata (RFC 9728), served at
 * /.well-known/oauth-protected-resource and the path-suffixed form
 * /.well-known/oauth-protected-resource/api/mcp through a rewrite in
 * next.config.ts, which passes the suffix as ?res=. Claude requires
 * `resource` to equal the URL you typed and uses only
 * authorization_servers[0].
 */
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const expected = wrongHost(req);
  if (expected) return wrongHostResponse(expected);

  /*
   * Don't claim to protect a resource that doesn't exist. A rewritten request
   * reaches this handler with its original URL, so the suffix is read from
   * the path; ?res= covers a direct call to this route.
   */
  const url = new URL(req.url);
  const fromPath = /^\/\.well-known\/oauth-protected-resource\/(.+)$/.exec(url.pathname)?.[1];
  const suffix = (url.searchParams.get("res") ?? fromPath ?? "").replace(/^\/+|\/+$/g, "");
  if (suffix && suffix !== "api/mcp") return json({ error: "not_found", error_description: "No such protected resource." }, 404);

  const base = issuer(req);
  return json({
    resource: mcpResource(base),
    authorization_servers: [base],
    bearer_methods_supported: ["header"],
    scopes_supported: SCOPES,
    resource_name: "Yearlong",
    resource_documentation: `${base}/`,
  });
}

export const OPTIONS = preflight;
