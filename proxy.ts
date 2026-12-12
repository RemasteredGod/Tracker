import { NextResponse, type NextRequest } from "next/server";
import { ACCOUNT_COOKIE_NAME, accountCookieLooksValid, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Every route except /login, /day, /today and /public (public day and booking page), /pricing, /terms, /privacy, /refunds and /contact, /signup, /signin, /account, /verify, /forgot and /reset (customer accounts), static
 * assets, the cron endpoint (CRON_SECRET) and the MCP/OAuth API (OAuth tokens) requires a valid
 * session cookie. Signed-out visitors to "/" see the Yearlong landing page.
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
  p === "/api/paddle/webhook" ||      // Paddle notifications: checks the Paddle-Signature header
  p.startsWith("/.well-known/");      // discovery documents are public by design

const LANDING = "/yearlong-landing.html";
const PUBLIC_PAGES = new Set(["/pricing", "/plan", "/terms", "/privacy", "/refunds", "/contact"]);

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Old domain -> useyearlong.com, 308 so the path and query survive. Off unless
  // CANONICAL_REDIRECT=1. The API and discovery paths are left alone: the phone app and
  // connected AI apps still use reachify.quest (see mobile/src/net.ts, mobile/eas.json).
  if (process.env.CANONICAL_REDIRECT === "1" && !pathname.startsWith("/api/") && !pathname.startsWith("/.well-known/")) {
    const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
    if (host === "reachify.quest" || host === "www.reachify.quest") {
      return NextResponse.redirect(new URL(pathname + search, "https://useyearlong.com"), 308);
    }
  }

  if (CARRIES_OWN_CREDENTIALS(pathname)) return NextResponse.next();

  const owner = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  // A customer's session cookie. Payment is checked on the server for every page and action
  // (lib/tenant.ts); an unpaid customer who gets this far is sent on to /account from there.
  const signedIn = owner || (await accountCookieLooksValid(request.cookies.get(ACCOUNT_COOKIE_NAME)?.value));

  if (pathname === "/login") {
    return owner ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }

  // Public read-only day/booking page: /day (also /today and /public).
  if (pathname === "/day") {
    const url = request.nextUrl.clone();
    url.pathname = "/today";
    return NextResponse.rewrite(url);
  }
  if (pathname === "/today" || pathname === "/public") return NextResponse.next();
  // Pricing and legal pages: public, so Paddle and AI app directories can verify them.
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();
  // Yearlong customer accounts check their own cookie (lib/accounts.ts), which never opens the tracker.
  if (["/signup", "/signin", "/account", "/verify", "/forgot", "/reset"].includes(pathname)) return NextResponse.next();
  // The Yearlong landing page (a static file in public/) is shown at "/" to signed-out visitors.
  if (pathname === LANDING) return NextResponse.next();
  if (!signedIn && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = LANDING;
    return NextResponse.rewrite(url);
  }

  if (!signedIn) {
    const url = new URL("/signin", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|sitemap.xml|robots.txt|og-image.png|sw.js|icons/|fonts/|api/cron/).*)"],
};
