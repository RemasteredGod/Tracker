import {
  clientAuthenticated, clientCredentials, formOrJson, getClient, guarded, json, oauthError, preflight, revokeToken,
  wrongHost, wrongHostResponse,
} from "@/lib/oauth";

/*
 * Token revocation (RFC 7009), so an app can hand back its own access or
 * refresh token when you disconnect it on its side. Per the RFC this answers
 * 200 even for a token it has never seen, so it can't be used to probe which
 * tokens exist. Revoking from this side is Settings → AI connections →
 * Disconnect, which deletes the app and cascades to every token it holds.
 */
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return guarded(async () => {
    const expected = wrongHost(req);
    if (expected) return wrongHostResponse(expected);

    const params = await formOrJson(req);
    const creds = clientCredentials(req, params);
    const client = await getClient(creds.id);
    if (!client || !clientAuthenticated(client, creds.secret)) {
      return oauthError("invalid_client", "Unknown app, or the wrong client secret.", 401);
    }
    const token = params.get("token");
    if (token) await revokeToken(token, client.id);
    return json({});
  });
}

export const OPTIONS = preflight;
