import {
  clientAuthenticated, clientCredentials, consumeCode, formOrJson, getClient, guarded, issuer, issueTokens, json,
  oauthError, pkceMatches, preflight, resourceMismatch, useRefreshToken, wrongHost, wrongHostResponse,
} from "@/lib/oauth";

/*
 * Token endpoint: authorization_code (PKCE) and refresh_token.
 *
 * The client row is read from the database rather than re-resolved from its
 * metadata URL, so this path never makes an outbound request: the consent
 * page already cached the document, and the code itself records which client
 * it belongs to.
 */
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return guarded(async () => {
    const expected = wrongHost(req);
    if (expected) return wrongHostResponse(expected);

    const base = issuer(req);
    const params = await formOrJson(req);
    const creds = clientCredentials(req, params);
    const client = await getClient(creds.id);
    if (!client || !clientAuthenticated(client, creds.secret)) {
      return oauthError("invalid_client", "Unknown app, or the wrong client secret.", 401);
    }
    // RFC 8707: this server protects exactly one resource.
    if (resourceMismatch(params, base)) {
      return oauthError("invalid_target", "`resource` must be this connector's MCP URL.");
    }

    const grant = params.get("grant_type");

    if (grant === "authorization_code") {
      const code = params.get("code");
      const verifier = params.get("code_verifier");
      if (!code || !verifier) return oauthError("invalid_request", "code and code_verifier are required.");
      const row = await consumeCode(code);
      // A replayed code is already gone: invalid_grant, never invalid_request.
      if (!row || row.client_id !== client.id) return oauthError("invalid_grant", "That code is invalid, used or expired.");
      const sent = params.get("redirect_uri");
      // The exact URI the code was issued for, port included (RFC 6749 §4.1.3).
      if (sent && sent !== row.redirect_uri) {
        return oauthError("invalid_grant", "redirect_uri doesn't match the one the code was issued for.");
      }
      if (!pkceMatches(verifier, row.code_challenge)) return oauthError("invalid_grant", "The PKCE check failed.");
      const tokens = await issueTokens(client.id, row.user_id);
      if (!tokens) return oauthError("invalid_grant", "This app was disconnected. Connect it again.");
      return json(tokens);
    }

    if (grant === "refresh_token") {
      const refresh = params.get("refresh_token");
      const userId = refresh ? await useRefreshToken(refresh, client.id) : null;
      if (!userId) return oauthError("invalid_grant", "That refresh token is invalid, used or expired.");
      const tokens = await issueTokens(client.id, userId);
      if (!tokens) return oauthError("invalid_grant", "This app was disconnected. Connect it again.");
      return json(tokens);
    }

    return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
  });
}

export const OPTIONS = preflight;
