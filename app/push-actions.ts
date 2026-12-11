"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { sendToAll } from "@/lib/push";
import { must } from "@/lib/supabase";
import { enterAs, udb } from "@/lib/tenant";

interface BrowserSubscription {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** Save this device's push subscription (from PushManager.subscribe().toJSON()). */
export async function savePushSubscription(sub: BrowserSubscription, label: string): Promise<void> {
  enterAs(await requireSession());
  const { endpoint, keys } = sub ?? {};
  if (!isStr(endpoint, 1000) || !/^https:\/\//.test(endpoint) || !isStr(keys?.p256dh, 200) || !isStr(keys?.auth, 100)) {
    throw new Error("That subscription doesn’t look valid.");
  }
  must(
    await udb().from("push_subscriptions").upsert(
      { endpoint, p256dh: keys!.p256dh, auth: keys!.auth, label: label.slice(0, 80) || null },
      { onConflict: "endpoint" },
    ),
  );
  revalidatePath("/settings");
}

export async function removePushSubscription(endpointOrId: string): Promise<void> {
  enterAs(await requireSession());
  const col = /^https:\/\//.test(endpointOrId) ? "endpoint" : "id";
  must(await udb().from("push_subscriptions").delete().eq(col, endpointOrId));
  revalidatePath("/settings");
}

export async function sendTestPush(): Promise<number> {
  enterAs(await requireSession());
  return sendToAll({ title: "Yearlong", body: "Notifications are working.", url: "/settings", tag: "test" });
}
