import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { db, must } from "./supabase";
import { sendToAll } from "./push";
import { ownerCtx, runAs } from "./tenant";
import { orderConfirmationEmail, sendMail } from "./email";

/**
 * Paddle Billing for Yearlong registrations. A signed-in customer pays from
 * /account: the server creates the Paddle transaction (tied to their account),
 * the browser opens checkout for it, and Paddle reports the payment to
 * /api/paddle/webhook, which records it in `registrations`.
 */

export type PaddleEnv = "sandbox" | "production";

export function paddleEnv(): PaddleEnv {
  return process.env.PADDLE_ENVIRONMENT?.trim() === "production" ? "production" : "sandbox";
}

/** True when everything checkout needs is set. */
export function checkoutConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim() && process.env.PADDLE_PRICE_ID?.trim() && process.env.PADDLE_API_KEY?.trim(),
  );
}

export interface CheckoutStart {
  environment: PaddleEnv;
  clientToken: string;
  transactionId: string;
}

/**
 * Creates a Paddle transaction for this account. The account id rides in
 * custom_data, set here on the server, so the browser can't attach a payment
 * to someone else's account.
 */
export async function startCheckout(account: { id: string; email: string; name: string | null; paddle_customer_id: string | null }): Promise<CheckoutStart> {
  const clientToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN?.trim();
  const priceId = process.env.PADDLE_PRICE_ID?.trim();
  if (!clientToken || !priceId || !checkoutConfigured()) throw new Error("Paddle checkout isn't configured.");

  let customerId = account.paddle_customer_id;
  if (!customerId) {
    customerId = await findOrCreateCustomer(account.email, account.name);
    await db().from("accounts").update({ paddle_customer_id: customerId }).eq("id", account.id);
  }
  const txn = await paddleApi<{ id: string }>("POST", "/transactions", {
    items: [{ price_id: priceId, quantity: 1 }],
    customer_id: customerId,
    custom_data: { account_id: account.id },
    collection_mode: "automatic",
  });
  return { environment: paddleEnv(), clientToken, transactionId: txn.id };
}

async function findOrCreateCustomer(email: string, name: string | null): Promise<string> {
  const found = await paddleApi<{ id: string }[]>("GET", `/customers?email=${encodeURIComponent(email)}`);
  if (found[0]?.id) return found[0].id;
  const created = await paddleApi<{ id: string }>("POST", "/customers", { email, ...(name ? { name } : {}) });
  return created.id;
}

async function paddleApi<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.PADDLE_API_KEY?.trim();
  if (!key) throw new Error("PADDLE_API_KEY is not set.");
  const res = await fetch(`${API_BASE[paddleEnv()]}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { code?: string; detail?: string } };
  if (!res.ok || json.data === undefined) {
    throw new Error(`Paddle ${method} ${path.split("?")[0]} failed: ${res.status} ${json.error?.code ?? ""} ${json.error?.detail ?? ""}`.trim());
  }
  return json.data;
}

export interface Registration {
  subscription_id: string;
  status: string | null;
  amount: string | null;
  currency: string | null;
  first_paid_at: string | null;
  next_billed_at: string | null;
  scheduled_change: string | null;
}

/** The account's most recent paid registration that isn't canceled, or null (then the account can pay again). */
/**
 * A short-lived link to Paddle's customer portal, where the customer sees receipts, changes
 * their card and cancels the renewal. Paddle authenticates the link itself.
 */
export async function billingPortalUrl(customerId: string, subscriptionIds: string[]): Promise<string> {
  const data = await paddleApi<{ urls: { general: { overview: string } } }>(
    "POST",
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    subscriptionIds.length ? { subscription_ids: subscriptionIds } : {},
  );
  return data.urls.general.overview;
}

export async function registrationFor(accountId: string): Promise<Registration | null> {
  const rows = must<Registration[]>(
    await db()
      .from("registrations")
      .select("subscription_id,status,amount,currency,first_paid_at,next_billed_at,scheduled_change")
      .eq("account_id", accountId)
      .not("first_paid_at", "is", null)
      .or("status.is.null,status.neq.canceled")
      .order("first_paid_at", { ascending: false })
      .limit(1)
      // A signal opts this GET out of Next's per-render fetch memoization, so a read
      // after syncFromPaddle's writes sees them instead of the earlier empty result.
      .abortSignal(new AbortController().signal),
  );
  return rows[0] ?? null;
}

interface PaddleSubscription {
  id: string;
  status: string;
  customer_id: string;
  custom_data: { account_id?: unknown } | null;
  currency_code: string;
  first_billed_at: string | null;
  started_at: string | null;
  next_billed_at: string | null;
  updated_at: string;
  canceled_at: string | null;
  scheduled_change: { action?: string } | null;
  items: { price?: { id?: string; unit_price?: { amount?: string } } }[];
}

/**
 * Asks Paddle directly for this account's live subscriptions and records any
 * the webhook hasn't (yet). Webhooks stay the normal path; this covers a late
 * or failed delivery, so a paid customer never sees the Pay button again.
 * Returns the registration afterwards, or null when there is none.
 */
export async function syncFromPaddle(account: { id: string; paddle_customer_id: string | null }): Promise<Registration | null> {
  if (!account.paddle_customer_id || !process.env.PADDLE_API_KEY?.trim()) return registrationFor(account.id);
  const subs = await paddleApi<PaddleSubscription[]>(
    "GET",
    `/subscriptions?customer_id=${encodeURIComponent(account.paddle_customer_id)}&status=active,trialing,past_due,paused`,
  );
  for (const s of subs) {
    const existing = await findRegistration(s.id);
    if (existing?.first_paid_at && existing.status_at && new Date(existing.status_at) >= new Date(s.updated_at)) continue;
    const paidAt = s.first_billed_at ?? s.started_at;
    await saveRegistration(s.id, {
      customer_id: s.customer_id,
      status: s.status,
      price_id: s.items[0]?.price?.id ?? null,
      next_billed_at: s.next_billed_at,
      scheduled_change: s.scheduled_change?.action ?? null,
      canceled_at: s.canceled_at,
      status_at: s.updated_at,
      ...(existing?.first_paid_at || !paidAt
        ? {}
        : { first_paid_at: paidAt, last_paid_at: paidAt, amount: s.items[0]?.price?.unit_price?.amount ?? null, currency: s.currency_code }),
    }, { custom_data: s.custom_data, customer_id: s.customer_id });
  }
  return registrationFor(account.id);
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

/**
 * The Yearlong account a payment belongs to: the account_id our server put in
 * custom_data, else the account holding this Paddle customer.
 */
async function accountFor(data: { custom_data?: { account_id?: unknown } | null; customer_id?: string | null }): Promise<string | null> {
  const fromData = data.custom_data?.account_id;
  if (typeof fromData === "string" && /^[0-9a-f-]{36}$/i.test(fromData)) {
    const rows = must<{ id: string }[]>(await db().from("accounts").select("id").eq("id", fromData).limit(1));
    if (rows[0]) return rows[0].id;
  }
  if (!data.customer_id) return null;
  const rows = must<{ id: string }[]>(await db().from("accounts").select("id").eq("paddle_customer_id", data.customer_id).limit(1));
  return rows[0]?.id ?? null;
}

/** Inserts or updates the registration for a subscription. */
async function saveRegistration(subscriptionId: string, fields: Record<string, unknown>, data: Parameters<typeof accountFor>[0]): Promise<void> {
  const accountId = await accountFor(data);
  const row = { ...fields, ...(accountId ? { account_id: accountId } : {}), subscription_id: subscriptionId, updated_at: new Date().toISOString() };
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
  }, s);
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
  }, t);
  if (isNew) {
    // Push is best effort: a failure here must not make Paddle retry a saved payment.
    // To the owner's devices only.
    await runAs(ownerCtx(), () => sendToAll({
      title: "New Yearlong registration",
      body: email ? `${email} registered for 2027.` : "Someone registered for 2027.",
      tag: `registration-${subscriptionId}`,
    })).catch(() => 0);
  }
  // After the 2xx goes back to Paddle (it allows 5 s); SMTP can take a few seconds.
  after(() => sendOrderConfirmation(subscriptionId));
}

/**
 * Emails the buyer "you're registered" once per subscription. The row is
 * claimed first (confirmation_sent_at), so retries, replays and parallel
 * deliveries can't send twice; a failed send releases the claim, and the
 * next delivery of a payment event tries again. Never throws.
 */
export async function sendOrderConfirmation(subscriptionId: string): Promise<void> {
  try {
    const claimed = must<{ account_id: string | null; email: string | null; amount: string | null; currency: string | null; first_paid_at: string | null; next_billed_at: string | null }[]>(
      await db()
        .from("registrations")
        .update({ confirmation_sent_at: new Date().toISOString() })
        .eq("subscription_id", subscriptionId)
        .is("confirmation_sent_at", null)
        .not("first_paid_at", "is", null)
        .select("account_id,email,amount,currency,first_paid_at,next_billed_at"),
    );
    const reg = claimed[0];
    if (!reg) return; // already sent, or not paid yet
    let to = reg.email;
    let name: string | null = null;
    if (reg.account_id) {
      const rows = must<{ email: string; name: string | null }[]>(await db().from("accounts").select("email,name").eq("id", reg.account_id).limit(1));
      if (rows[0]) ({ email: to, name } = rows[0]);
    }
    if (!to) return;
    try {
      await sendMail(orderConfirmationEmail(to, name, { amount: reg.amount, currency: reg.currency, paidAt: reg.first_paid_at, nextBilledAt: reg.next_billed_at }));
    } catch (err) {
      await db().from("registrations").update({ confirmation_sent_at: null }).eq("subscription_id", subscriptionId);
      throw err;
    }
  } catch (err) {
    console.error("order confirmation email failed", subscriptionId, err);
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
