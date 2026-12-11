import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db, must } from "./supabase";
import { sendToAll } from "./push";

/**
 * Paddle Billing for Yearlong registrations: the landing page opens Paddle
 * checkout (see /api/paddle/config) and Paddle reports purchases to
 * /api/paddle/webhook, which records them in `registrations`.
 */

export type PaddleEnv = "sandbox" | "production";

export function paddleEnv(): PaddleEnv {
  return process.env.PADDLE_ENVIRONMENT?.trim() === "production" ? "production" : "sandbox";
}

/** What the landing page needs to open checkout. All of it is public. Null when checkout isn't set up. */
export function checkoutConfig(): { environment: PaddleEnv; clientToken: string; priceId: string } | null {
  const clientToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim();
  const priceId = process.env.PADDLE_PRICE_ID?.trim();
  if (!clientToken || !priceId) return null;
  return { environment: paddleEnv(), clientToken, priceId };
}

/** Oldest signature timestamp accepted, in seconds (same as Paddle's SDKs). Retries carry a fresh one. */
const MAX_SIGNATURE_AGE_S = 5;

/**
 * Checks the `Paddle-Signature` header (`ts=…;h1=…`) against the raw body:
 * HMAC-SHA256 of `${ts}:${body}` with the destination's secret. During a secret
 * rotation Paddle sends one h1 per secret, so any match is enough.
 */
export function verifySignature(rawBody: string, header: string, secret: string, nowS = Date.now() / 1000): boolean {
  let ts = "";
  const sigs: string[] = [];
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === "ts") ts = v;
    else if (k === "h1") sigs.push(v);
  }
  if (!/^\d+$/.test(ts) || !sigs.length) return false;
  if (Math.abs(nowS - Number(ts)) > MAX_SIGNATURE_AGE_S) return false;
  const want = createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest();
  return sigs.some((h) => {
    if (!/^[0-9a-f]{64}$/i.test(h)) return false;
    return timingSafeEqual(Buffer.from(h, "hex"), want);
  });
}

export interface PaddleEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

/**
 * Records the event once. Returns false when it was already handled (a retry
 * or replay). If handling then fails, call `forgetEvent` so the retry runs it again.
 */
export async function claimEvent(e: PaddleEvent): Promise<boolean> {
  const res = await db().from("paddle_events").insert({ event_id: e.event_id, event_type: e.event_type, occurred_at: e.occurred_at });
  if (res.error?.code === "23505") return false;
  must(res);
  return true;
}

export async function forgetEvent(eventId: string): Promise<void> {
  await db().from("paddle_events").delete().eq("event_id", eventId);
}

const API_BASE: Record<PaddleEnv, string> = {
  sandbox: "https://sandbox-api.paddle.com",
  production: "https://api.paddle.com",
};

/** The buyer's email, looked up with the server API key. Null if the key is missing or the call fails or is slow. */
async function customerEmail(customerId: string): Promise<string | null> {
  const key = process.env.PADDLE_API_KEY?.trim();
  if (!key || !/^ctm_[a-z0-9]+$/.test(customerId)) return null;
  try {
    const res = await fetch(`${API_BASE[paddleEnv()]}/customers/${customerId}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(2500), // Paddle wants a reply within 5 s
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { email?: string } };
    return body.data?.email ?? null;
  } catch {
    return null;
  }
}

interface RegistrationRow {
  id: string;
  email: string | null;
  first_paid_at: string | null;
  status_at: string | null;
}

async function findRegistration(subscriptionId: string): Promise<RegistrationRow | null> {
  const rows = must<RegistrationRow[]>(
    await db().from("registrations").select("id,email,first_paid_at,status_at").eq("subscription_id", subscriptionId).limit(1),
  );
  return rows[0] ?? null;
}

/** Inserts or updates the registration for a subscription. */
async function saveRegistration(subscriptionId: string, fields: Record<string, unknown>): Promise<void> {
  const row = { ...fields, subscription_id: subscriptionId, updated_at: new Date().toISOString() };
  must(await db().from("registrations").upsert(row, { onConflict: "subscription_id" }));
}

function firstPrice(data: { items?: { price?: { id?: string }; price_id?: string }[] }): string | null {
  const item = data.items?.[0];
  return item?.price?.id ?? item?.price_id ?? null;
}

/** subscription.*: status, renewal date and scheduled cancellation. Older events than the stored one are ignored. */
async function onSubscription(e: PaddleEvent): Promise<void> {
  const s = e.data;
  if (!s?.id) return;
  const existing = await findRegistration(s.id);
  if (existing?.status_at && new Date(existing.status_at) > new Date(e.occurred_at)) return;
  await saveRegistration(s.id, {
    customer_id: s.customer_id ?? null,
    status: s.status ?? null,
    price_id: firstPrice(s),
    next_billed_at: s.next_billed_at ?? null,
    scheduled_change: s.scheduled_change?.action ?? null,
    canceled_at: s.canceled_at ?? null,
    status_at: e.occurred_at,
    ...(existing?.email ? {} : { email: await customerEmail(s.customer_id) }),
  });
}

/** transaction.completed: a payment went through. The first one for a subscription is a new registration. */
async function onTransactionCompleted(e: PaddleEvent): Promise<void> {
  const t = e.data;
  const subscriptionId: string | undefined = t?.subscription_id;
  if (!subscriptionId) return; // one-off charges aren't registrations
  const existing = await findRegistration(subscriptionId);
  const paidAt: string = t.billed_at ?? e.occurred_at;
  const email = existing?.email ?? (await customerEmail(t.customer_id));
  const isNew = !existing?.first_paid_at;
  await saveRegistration(subscriptionId, {
    customer_id: t.customer_id ?? null,
    email,
    price_id: firstPrice(t),
    amount: t.details?.totals?.grand_total ?? null,
    currency: t.currency_code ?? null,
    last_paid_at: paidAt,
    ...(isNew ? { first_paid_at: paidAt } : {}),
  });
  if (isNew) {
    // Push is best effort: a failure here must not make Paddle retry a saved payment.
    await sendToAll({
      title: "New Yearlong registration",
      body: email ? `${email} registered for 2027.` : "Someone registered for 2027.",
      tag: `registration-${subscriptionId}`,
    }).catch(() => 0);
  }
}

/** customer.updated: keep the email current. */
async function onCustomer(e: PaddleEvent): Promise<void> {
  const c = e.data;
  if (!c?.id || !c.email) return;
  must(await db().from("registrations").update({ email: c.email, updated_at: new Date().toISOString() }).eq("customer_id", c.id));
}

export async function handleEvent(e: PaddleEvent): Promise<void> {
  if (e.event_type.startsWith("subscription.")) return onSubscription(e);
  if (e.event_type === "transaction.completed") return onTransactionCompleted(e);
  if (e.event_type === "customer.created" || e.event_type === "customer.updated") return onCustomer(e);
}
