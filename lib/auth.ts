import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken } from "./session";

/**
 * Defence in depth: proxy.ts already guards every route, but server actions
 * and data loaders check the session again before touching the database.
 *
 * `/api/mcp` is the one exception, by design: it authenticates an AI app with
 * an OAuth bearer token instead and never reads this cookie.
 */
export async function hasSession(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function requireSession(): Promise<void> {
  if (!(await hasSession())) {
    redirect("/login");
  }
}

export function displayName(): string {
  return process.env.APP_DISPLAY_NAME?.trim() || process.env.APP_USER_ID?.trim() || "there";
}
