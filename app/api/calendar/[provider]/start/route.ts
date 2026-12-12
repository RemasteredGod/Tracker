import { NextResponse } from "next/server";
import { connectFeatureOn } from "@/lib/calendar-connections";
import { encryptSecret, randomToken, sha256Base64Url } from "@/lib/calendar-crypto";
import { authorizeUrl, OAUTH_COOKIE, redirectUri, requestOrigin, type OAuthProvider } from "@/lib/calendar-providers";
import { resolveUser } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Sends the signed-in customer to Google or Microsoft to allow read-only calendar access. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (provider !== "google" && provider !== "microsoft") return NextResponse.json({ error: "Unknown provider" }, { status: 404 });
  const p: OAuthProvider = provider;
  const back = (flag: string) => NextResponse.redirect(new URL(`/settings?calendar=${flag}#set-calendars`, requestOrigin(req)));

  const who = await resolveUser();
  if (who.kind !== "user") return NextResponse.redirect(new URL("/signin", requestOrigin(req)));

  const state = randomToken(32);
  const verifier = randomToken(48);
  const redirect = redirectUri(p, requestOrigin(req));
  let url: string | null = null;
  let sealed: string;
  try {
    if (!connectFeatureOn()) return back("unavailable");
    url = authorizeUrl(p, redirect, state, sha256Base64Url(verifier));
    // Everything the callback must check, sealed (encrypted and tamper-proof) in a cookie only this browser holds.
    sealed = encryptSecret(JSON.stringify({ s: state, v: verifier, p, u: who.ctx.userId, r: redirect, e: Date.now() + 10 * 60_000 }), "oauth-state");
  } catch {
    return back("unavailable");
  }
  if (!url) return back("unavailable");

  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, sealed, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/calendar", maxAge: 10 * 60,
  });
  return res;
}
