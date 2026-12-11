"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { enterAs } from "@/lib/tenant";
import { registerClient, revokeAllClients, revokeClient, validRedirectUri } from "@/lib/oauth";

/*
 * Settings → AI connections. Every action acts on the signed-in account's own
 * connections only, so each one resolves the user first.
 *
 * F-003 (agent keys) adds revokeAllKeys() alongside disconnectAll(), and
 * "Disconnect all" should call both.
 */

/** Disconnect one AI app: it and all its tokens go (cascade). Its activity log stays. */
export async function disconnectApp(id: string): Promise<void> {
  const user = await requireSession();
  enterAs(user);
  await revokeClient(id, user.userId);
  revalidatePath("/settings");
}

/**
 * Disconnect every AI app. This is what to press after a password change or a
 * suspected leak: AI tokens are deliberately independent of the browser
 * session, so changing APP_PASSWORD or SESSION_SECRET does not revoke them.
 */
export async function disconnectAll(): Promise<number> {
  const user = await requireSession();
  enterAs(user);
  const removed = await revokeAllClients(user.userId);
  revalidatePath("/settings");
  return removed;
}

export type ManualClientResult =
  | { ok: true; client_id: string; client_secret: string | null }
  | { ok: false; error: string };

/**
 * Pre-register an app by hand. The Gemini app's automatic registration is
 * documented as unreliable and its dev-mode UI offers to take a client ID and
 * secret instead, so this is the recovery path for it.
 */
export async function addManualClient(input: { name: string; redirect_uri: string; wantsSecret: boolean }): Promise<ManualClientResult> {
  const user = await requireSession();
  enterAs(user);
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Give the app a name." };
  if (!validRedirectUri(input.redirect_uri.trim())) {
    return { ok: false, error: "The return address must be an https URL (or http on localhost) with no query or fragment." };
  }
  const { id, secret } = await registerClient({
    name,
    redirect_uris: [input.redirect_uri.trim()],
    wantsSecret: input.wantsSecret,
    kind: "manual",
    ownerUserId: user.userId,
  });
  revalidatePath("/settings");
  return { ok: true, client_id: id, client_secret: secret };
}
