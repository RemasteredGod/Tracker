import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken } from "./session";

/**
 * Defence in depth: proxy.ts already guards every route, but server actions
 * and data loaders check the session again before touching the database.
 */
export async function requireSession(): Promise<void> {
  const store = await cookies();
  if (!(await verifySessionToken(store.get(SESSION_COOKIE)?.value))) {
    redirect("/login");
  }
}

export function displayName(): string {
  return process.env.APP_DISPLAY_NAME?.trim() || process.env.APP_USER_ID?.trim() || "there";
}
