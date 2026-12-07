import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Every route except /login, /today and /public (public view of today's tasks), static
 * assets, the cron endpoint (CRON_SECRET) and the MCP/OAuth API (OAuth tokens) requires a valid
 * session cookie. Signed-out visitors to "/" see /today instead of the login.
 */

/*
 * Routes that carry their own credentials, so the session cookie is not read
 * for them. The policy lives here rather than in the matcher regex, where
 * `api/mcp` would also have exempted a future /api/mcp-anything route.
 *
 * /oauth/authorize is deliberately *not* on this list: the consent page sits
 * behind the login, so a signed-out owner is sent to /login?next=… and comes
 * back with every query parameter intact.
 */
const CARRIES_OWN_CREDENTIALS = (p: string) =>
  p === "/api/mcp" ||                 // checks its own OAuth bearer token
  p.startsWith("/api/mobile/") ||     // mobile app: own bearer token, checked in each route
  p.startsWith("/api/oauth/") ||      // public OAuth endpoints; /decide checks the session itself
  p.startsWith("/.well-known/");      // discovery documents are public by design

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (CARRIES_OWN_CREDENTIALS(pathname)) return NextResponse.next();

  const signedIn = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    return signedIn ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }

  // Public read-only view of today's tasks: shown at "/" to signed-out visitors.
  if (pathname === "/today" || pathname === "/public") return NextResponse.next();
  if (!signedIn && pathname === "/") {
    // Keep the query (?date=) so the landing page's day picker works at "/".
    const url = request.nextUrl.clone();
    url.pathname = "/today";
    return NextResponse.rewrite(url);
  }

  if (!signedIn) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|icons/|api/cron/).*)"],
};
