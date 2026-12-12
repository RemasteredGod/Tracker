import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { connectFeatureOn, saveOAuthConnection } from "@/lib/calendar-connections";
import { setUpYearlongCalendar } from "@/lib/calendar-push";
import { decryptSecret } from "@/lib/calendar-crypto";
import {
  emailFromIdToken, exchangeCode, googleAccountEmail, OAUTH_COOKIE, requestOrigin, type OAuthProvider,
} from "@/lib/calendar-providers";
import { resolveUser } from "@/lib/tenant";

export const dynamic = "force-dynamic";

interface Sealed { s: string; v: string; p: string; u: string; r: string; e: number }

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Where Google or Microsoft sends the customer back with a code. Checks the state, trades the code for tokens, stores them encrypted. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (provider !== "google" && provider !== "microsoft") return NextResponse.json({ error: "Unknown provider" }, { status: 404 });
  const p: OAuthProvider = provider;

  const origin = requestOrigin(req);
  const done = (flag: string) => {
    const res = NextResponse.redirect(new URL(`/settings?calendar=${flag}#set-calendars`, origin));
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/calendar", maxAge: 0 }); // single use
    return res;
  };

  const who = await resolveUser();
  if (who.kind !== "user") return NextResponse.redirect(new URL("/signin", origin));
  if (!connectFeatureOn()) return done("unavailable");

  const q = new URL(req.url).searchParams;
  // The customer said no, or the provider refused.
  if (q.get("error")) return done(q.get("error") === "access_denied" ? "denied" : "failed");
  const code = q.get("code"), state = q.get("state");
  if (!code || !state) return done("failed");

  // State: must match the sealed cookie from this browser, for this provider, this user, not expired.
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${OAUTH_COOKIE}=`))?.slice(OAUTH_COOKIE.length + 1);
  let sealed: Sealed;
  try {
    sealed = JSON.parse(decryptSecret(decodeURIComponent(cookie ?? ""), "oauth-state")) as Sealed;
  } catch {
    return done("failed");
  }
  if (sealed.p !== p || sealed.u !== who.ctx.userId || sealed.e < Date.now() || !same(sealed.s, state)) return done("failed");

  try {
    const tokens = await exchangeCode(p, code, sealed.v, sealed.r);
    const email = p === "google" ? await googleAccountEmail(tokens.accessToken) : emailFromIdToken(tokens.idToken);
    const id = await saveOAuthConnection(who.ctx.userId, p, email, tokens);
    // Google with write access: find or create the "Yearlong" calendar. A failure here only shows in Settings.
    if (p === "google") await setUpYearlongCalendar(who.ctx.userId, id).catch(() => {});
  } catch (e) {
    // Only our own fixed messages and error names are logged, never a token or a provider body.
    console.error(`[calendar-connect] ${p} callback failed: ${e instanceof Error ? e.message : "unknown"}`);
    return done("failed");
  }
  return done("connected");
}
