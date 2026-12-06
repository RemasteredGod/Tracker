import { issuer, json, preflight, SCOPES, wrongHost, wrongHostResponse } from "@/lib/oauth";

/*
 * Authorization server metadata (RFC 8414), served at
 * /.well-known/oauth-authorization-server and /.well-known/openid-configuration
 * (both plain and path-suffixed) through rewrites in next.config.ts.
 *
 * Two flags carry the whole feature:
 *  - client_id_metadata_document_supported, with "none" in
 *    token_endpoint_auth_methods_supported, is what makes Claude pick CIMD
 *    instead of registering a new client on every connection;
 *  - authorization_response_iss_parameter_supported is what earns ChatGPT's
 *    stable redirect URI, and Gemini CLI refuses a response without `iss`.
 * private_key_jwt is deliberately absent: clients pick from the intersection,
 * and leaving it out keeps every app on the public PKCE flow (no JWKS).
 * offline_access is absent too: a refresh token is always returned.
 */
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const expected = wrongHost(req);
  if (expected) return wrongHostResponse(expected);

  const base = issuer(req);
  return json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: SCOPES,
    service_documentation: `${base}/`,
  });
}

export const OPTIONS = preflight;
