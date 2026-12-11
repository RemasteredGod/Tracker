import "server-only";
import webpush from "web-push";
import { must } from "./supabase";
import { udb } from "./tenant";

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string;
}

export interface PushRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string | null;
  last_digest: string | null;
  created_at: string;
}

/** Public key for the browser, or null when VAPID keys aren't set. */
export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

function configure(): boolean {
  const pub = vapidPublicKey();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return false;
  // A contact URL is required by the push services. Use your own mailto: if you like.
  webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || "https://example.com/tracker", pub, priv);
  return true;
}

export function pushConfigured(): boolean {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

export async function listSubscriptions(): Promise<PushRow[]> {
  return must<PushRow[]>(await udb().from("push_subscriptions").select("id,endpoint,p256dh,auth,label,last_digest,created_at"));
}

/** Sends to every saved device. Removes devices the push service says are gone. Returns how many got it. */
export async function sendToAll(payload: PushPayload, subs?: PushRow[]): Promise<number> {
  if (!configure()) return 0;
  const list = subs ?? (await listSubscriptions());
  let sent = 0;
  await Promise.all(
    list.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          { TTL: 60 * 60 * 6, urgency: "high" },
        );
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await udb().from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", code ?? err);
      }
    }),
  );
  return sent;
}
