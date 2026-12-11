import { resolveUser } from "@/lib/tenant";
import {
  approveClient, authRedirect, createCode, issuer, matchRedirectUri, resourceMismatch, runHousekeeping, S256_CHALLENGE,
  wrongHost,
} from "@/lib/oauth";
import { resolveClient } from "@/lib/oauth-cimd";
import { SetupError } from "@/lib/supabase";

/*
 * The consent decision for /oauth/authorize.
 *
 * This is a route handler rather than a server action on purpose: the whole
 * feature rests on an end-to-end round trip, and a server action's id is
 * build-specific, so the flow could not be scripted or tested.
 *
 * It is not a public endpoint:
 *  - a valid session cookie is required, the same check every page and server
 *    action makes;
 *  - Origin must be this site, which together with the SameSite=Lax session
 *    cookie is the posture Next gives server actions;
 *  - it re-resolves the client and re-matches the return address, so nothing
 *    the page rendered is trusted.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const bad = (status: number, message: string) =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export async function POST(req: Request) {
  const expected = wrongHost(req);
  if (expected) return bad(404, "wrong_host");
  // The account that presses Allow is the one whose data the app will see.
  const who = await resolveUser();
  if (who.kind === "unpaid") return bad(403, "Your Yearlong registration isn't active, so AI apps can't connect yet.");
  if (who.kind !== "user") return bad(401, "Sign in again, then retry the connection.");
  const userId = who.ctx.userId;

  const base = issuer(req);
  const origin = req.headers.get("origin");
  // Browsers always send Origin on a POST, so a missing one is not a browser.
  if (origin !== new URL(base).origin) return bad(403, "Blocked a cross-site request.");
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return bad(415, "Body must be JSON.");

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad(400, "Body must be JSON.");
  }

  try {
    const resolved = await resolveClient(body.client_id);
    if (!resolved.ok) return bad(400, resolved.error);
    const client = resolved.client;

    const redirectUri = matchRedirectUri(client.redirect_uris, body.redirect_uri);
    if (!redirectUri) return bad(400, "That return address isn't registered for this app.");

    const challenge = typeof body.code_challenge === "string" ? body.code_challenge : "";
    if (!S256_CHALLENGE.test(challenge)) return bad(400, "PKCE with code_challenge_method=S256 is required.");

    const resource = typeof body.resource === "string" ? body.resource : null;
    if (resourceMismatch(resource, base)) return bad(400, "That app asked for a different resource.");

    const state = typeof body.state === "string" && body.state.length <= 2048 ? body.state : null;

    if (body.approve !== true) {
      runHousekeeping();
      return Response.json(
        { redirect: authRedirect(redirectUri, base, { error: "access_denied", error_description: "You declined the connection.", state }) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // Registering is not approval; pressing Allow is, and only for this account.
    await approveClient(client.id, userId);
    const code = await createCode(client.id, redirectUri, challenge, userId);
    runHousekeeping();
    return Response.json(
      { redirect: authRedirect(redirectUri, base, { code, state }) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof SetupError) return bad(503, "The connector tables are missing. Run supabase/schema.sql.");
    console.error("[oauth/decide]", e);
    return bad(500, "Something went wrong.");
  }
}
