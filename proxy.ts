import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Every route except /login, /today and /public (public view of today's tasks), static
 * assets and the cron endpoint (which checks CRON_SECRET) requires a valid
 * session cookie. Signed-out visitors to "/" see /today instead of the login.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    return signedIn ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }

  // Public read-only view of today's tasks: shown at "/" to signed-out visitors.
  if (pathname === "/today" || pathname === "/public") return NextResponse.next();
  if (!signedIn && pathname === "/") return NextResponse.rewrite(new URL("/today", request.url));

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
