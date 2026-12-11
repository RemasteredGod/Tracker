import "server-only";
import { redirect } from "next/navigation";
import { me, resolveUser, type UserCtx } from "./tenant";

/**
 * Defence in depth: proxy.ts already sends signed-out visitors away, but every
 * page, server action and data loader resolves the user again before touching
 * the database. Resolving is what scopes udb() to that user (lib/tenant.ts).
 *
 * Who gets in: the owner (APP_USER_ID login) and customers with a paid,
 * active registration. A customer who hasn't paid is sent to /account.
 *
 * `/api/mcp` is the exception, by design: it authenticates an AI app with an
 * OAuth bearer token and runs as the account that approved it.
 */
export async function hasSession(): Promise<boolean> {
  return (await resolveUser()).kind === "user";
}

export async function requireSession(): Promise<UserCtx> {
  const r = await resolveUser();
  if (r.kind === "user") return r.ctx;
  redirect(r.kind === "unpaid" ? "/account" : "/signin");
}

/** Owner-only features (the public booking page, the Google calendar feed, owner settings). */
export async function requireOwner(): Promise<UserCtx> {
  const user = await requireSession();
  if (!user.isOwner) redirect("/");
  return user;
}

export function displayName(): string {
  return me().name;
}
