import {
  cleanName, guarded, json, oauthError, preflight, registerClient, runHousekeeping, validRedirectUri, wrongHost, wrongHostResponse,
} from "@/lib/oauth";
import { allowRegistration, pendingClientsFull } from "@/lib/oauth-limits";

/*
 * Dynamic client registration (RFC 7591), the fallback for clients that don't
 * support Client ID Metadata Documents (the Gemini app, older agents).
 * Registering is not approval: the row has approved_at null and the app can
 * do nothing until you press Allow on /oauth/authorize. Unapproved rows are
 * deleted after a day.
 *
 * This is the only endpoint an unauthenticated stranger can write to, so it
 * is rate-limited per IP and globally, and capped by pending rows.
 */
export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return guarded(async () => {
    const expected = wrongHost(req);
    if (expected) return wrongHostResponse(expected);

    const limit = await allowRegistration(req);
    if (!limit.ok) {
      return oauthError("temporarily_unavailable", "Too many apps registered recently. Try again later.", 429, {
        "Retry-After": String(limit.retryAfter),
      });
    }
    if (await pendingClientsFull()) {
      return oauthError("temporarily_unavailable", "Too many apps are waiting to be approved.", 429, { "Retry-After": "3600" });
    }

    // RFC 7591 §3.1: the registration request is JSON (the token endpoint is form-encoded).
    if (!(req.headers.get("content-type") ?? "").includes("application/json")) {
      return oauthError("invalid_client_metadata", "Body must be application/json.");
    }
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return oauthError("invalid_client_metadata", "Body must be JSON.");
    }

    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
    if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) {
      return oauthError(
        "invalid_redirect_uri",
        "redirect_uris must be 1–10 https URLs without a query or fragment (or http on localhost).",
      );
    }
    const method = typeof body.token_endpoint_auth_method === "string" ? body.token_endpoint_auth_method : "none";
    if (!["none", "client_secret_post", "client_secret_basic"].includes(method)) {
      return oauthError("invalid_client_metadata", "Unsupported token_endpoint_auth_method.");
    }

    const name = cleanName(body.client_name);
    const { id, secret } = await registerClient({ name, redirect_uris: uris as string[], wantsSecret: method !== "none" });
    runHousekeeping();

    return json(
      {
        client_id: id,
        ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: name,
        redirect_uris: uris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: method,
        scope: "tracker",
      },
      201,
    );
  });
}

export const OPTIONS = preflight;
