import "server-only";
import { after } from "next/server";
import type { CalEvent } from "./calendar";
import { fetchIcsText, IcsError } from "./calendar-ics";
import { calendarKey, decryptSecret, encryptSecret, fingerprint } from "./calendar-crypto";
import {
  deleteGoogleCalendar, googleEvents, microsoftEvents, PROVIDER_NAMES, ProviderError, providerConfig, refreshTokens, revokeGrant,
  type OAuthProvider, type Tokens,
} from "./calendar-providers";
import type { ISODate } from "./dates";
import { checkIcsUrl } from "./ics-url";
import { expandIcs, icsCalendarName, parseIcs } from "./ics-expand";
import { db, must } from "./supabase";

/**
 * Calendars a customer connected themselves (Google, Microsoft, iCal link), read-only. Rows live in
 * calendar_connections (supabase/migrations/20261212_calendar_connections.sql). Every query filters by the
 * signed-in user's id; tokens and links are encrypted (calendar-crypto.ts) and never logged.
 */

export const MAX_CONNECTIONS_PER_USER = 10;
const CACHE_TTL_MS = 5 * 60 * 1000;
const FAIL_BACKOFF_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 300;

export type ConnStatus = "active" | "needs_reconnect" | "error";
export type ConnProvider = OAuthProvider | "ics";

export interface ConnectionRow {
  id: string;
  user_id: string;
  provider: ConnProvider;
  account_email: string | null;
  label: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expires_at: string | null;
  ics_url_enc: string | null;
  scope: string | null;
  yearlong_calendar_id: string | null;
  push_error: string | null;
  status: ConnStatus;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
}

/** What Settings may show: no tokens, no links. */
export interface ConnectionInfo {
  id: string;
  provider: ConnProvider;
  title: string;
  status: ConnStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** Google only: Yearlong may write to its own "Yearlong" calendar there. */
  writes: boolean;
  hasYearlongCalendar: boolean;
  pushError: string | null;
}

/** The scope that lets Yearlong create its own calendar in Google and write only there. */
export const GOOGLE_WRITE_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

export function canWrite(r: Pick<ConnectionRow, "provider" | "scope">): boolean {
  return r.provider === "google" && (r.scope ?? "").split(/\s+/).includes(GOOGLE_WRITE_SCOPE);
}

export interface ConnectedStatus {
  total: number;
  needsReconnect: number;
  failing: number;
}

/** The feature flag, and the key it needs. Off (or no key): the whole feature stays hidden or says "not available yet". */
export function connectFeatureOn(): boolean {
  return process.env.CALENDAR_CONNECT_ENABLED === "true" && calendarKey() !== null;
}

/** Which connect buttons work: the provider's client id and secret are set. iCal links need nothing else. */
export function availableProviders(): { google: boolean; microsoft: boolean; ics: boolean } {
  const on = connectFeatureOn();
  return { google: on && !!providerConfig("google"), microsoft: on && !!providerConfig("microsoft"), ics: on };
}

const COLUMNS =
  "id,user_id,provider,account_email,label,access_token_enc,refresh_token_enc,token_expires_at,ics_url_enc,scope,yearlong_calendar_id,push_error,status,last_synced_at,last_error,created_at";

export async function rowsFor(userId: string): Promise<ConnectionRow[]> {
  return must<ConnectionRow[]>(await db().from("calendar_connections").select(COLUMNS).eq("user_id", userId).order("created_at"));
}

/** Rows for Settings and for reading events. A missing table (migration not run yet) or database error means none. */
export async function safeRows(userId: string): Promise<ConnectionRow[]> {
  try {
    return await rowsFor(userId);
  } catch (e) {
    console.error("[calendar-connect] could not read connections:", e instanceof Error ? e.message : "unknown");
    return [];
  }
}

function titleOf(r: ConnectionRow): string {
  if (r.label) return r.label;
  if (r.account_email) return r.account_email;
  return r.provider === "ics" ? "Calendar link" : PROVIDER_NAMES[r.provider];
}

export async function listConnections(userId: string): Promise<ConnectionInfo[]> {
  if (!connectFeatureOn()) return [];
  return (await safeRows(userId)).map((r) => ({
    id: r.id, provider: r.provider, title: titleOf(r), status: r.status, lastSyncedAt: r.last_synced_at, lastError: r.last_error,
    writes: canWrite(r), hasYearlongCalendar: !!r.yearlong_calendar_id, pushError: r.push_error,
  }));
}

// ── Writing ──────────────────────────────────────────────────────────────────

async function countFor(userId: string): Promise<number> {
  const rows = must<{ id: string }[]>(await db().from("calendar_connections").select("id").eq("user_id", userId));
  return rows.length;
}

/** Saves (or replaces the tokens of) a Google or Microsoft connection. Throws a message that is safe to show. */
export async function saveOAuthConnection(userId: string, provider: OAuthProvider, email: string | null, tokens: Tokens): Promise<string> {
  if (!tokens.refreshToken) throw new Error(`${PROVIDER_NAMES[provider]} did not allow lasting access. Try again and accept every permission.`);
  const accountEmail = email ?? `${provider}-account`;
  const existing = must<{ id: string }[]>(
    await db().from("calendar_connections").select("id").eq("user_id", userId).eq("provider", provider).eq("account_email", accountEmail),
  );
  const values = {
    access_token_enc: encryptSecret(tokens.accessToken, userId),
    refresh_token_enc: encryptSecret(tokens.refreshToken, userId),
    token_expires_at: tokens.expiresAt.toISOString(),
    scope: tokens.scope,
    status: "active" as const,
    last_error: null,
    updated_at: new Date().toISOString(),
  };
  if (existing[0]) {
    must(await db().from("calendar_connections").update(values).eq("id", existing[0].id).eq("user_id", userId));
    clearConnectionCache();
    return existing[0].id;
  }
  if ((await countFor(userId)) >= MAX_CONNECTIONS_PER_USER) throw new Error(`You can connect up to ${MAX_CONNECTIONS_PER_USER} calendars.`);
  const [row] = must<{ id: string }[]>(
    await db().from("calendar_connections").insert({ user_id: userId, provider, account_email: accountEmail, ...values }).select("id"),
  );
  clearConnectionCache();
  return row.id;
}

/** Checks the link by reading it once, then stores it encrypted. Throws a message that is safe to show. */
export async function addIcsConnection(userId: string, link: string, label: string): Promise<void> {
  const checked = checkIcsUrl(link);
  if (!checked.ok) throw new Error(checked.error);
  if ((await countFor(userId)) >= MAX_CONNECTIONS_PER_USER) throw new Error(`You can connect up to ${MAX_CONNECTIONS_PER_USER} calendars.`);
  const href = checked.url.href;

  let text: string;
  try {
    text = await fetchIcsText(href);
    parseIcs(text);
  } catch (e) {
    throw new Error(e instanceof IcsError ? e.message : "That file could not be read as a calendar.");
  }
  const name = label.trim().slice(0, 120) || icsCalendarName(text) || checked.url.hostname;
  const { error } = await db().from("calendar_connections").insert({
    user_id: userId,
    provider: "ics",
    label: name,
    ics_url_enc: encryptSecret(href, userId),
    ics_url_hash: fingerprint(`${userId}:${href}`),
    status: "active",
    last_synced_at: new Date().toISOString(),
  });
  if (error?.code === "23505") throw new Error("That calendar is already connected.");
  if (error) must({ data: null, error });
  clearConnectionCache();
}

/** Deletes the stored tokens or link, and cancels the grant with Google. Only the owner of the row can remove it. */
export async function removeConnection(userId: string, id: string, opts: { deleteYearlongCalendar?: boolean } = {}): Promise<void> {
  const rows = must<ConnectionRow[]>(await db().from("calendar_connections").select(COLUMNS).eq("id", id).eq("user_id", userId).limit(1));
  const row = rows[0];
  if (!row) return;
  if (opts.deleteYearlongCalendar && row.provider === "google" && row.yearlong_calendar_id) {
    try {
      await deleteGoogleCalendar(await accessToken(row), row.yearlong_calendar_id);
    } catch {
      // the grant may already be gone; the customer can delete the calendar in Google themselves
    }
  }
  if (row.provider === "google" && row.refresh_token_enc) {
    try {
      await revokeGrant("google", decryptSecret(row.refresh_token_enc, userId));
    } catch {
      // unreadable token: nothing to revoke, still delete
    }
  }
  must(await db().from("calendar_connections").delete().eq("id", id).eq("user_id", userId));
  clearConnectionCache();
}

// ── Reading events ───────────────────────────────────────────────────────────

const cache = new Map<string, { at: number; events: CalEvent[] }>();
const failures = new Map<string, number>();
const refreshing = new Map<string, Promise<string>>();
/** Parsed iCal links by connection, so a week and a month view share one download. */
const feeds = new Map<string, { at: number; events: ReturnType<typeof parseIcs> }>();

export function clearConnectionCache(): void {
  cache.clear();
  failures.clear();
  feeds.clear();
}

function remember<K, V>(map: Map<K, V>, key: K, value: V): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_CACHE_ENTRIES) map.delete(map.keys().next().value as K);
}

export async function patch(row: ConnectionRow, values: Record<string, unknown>): Promise<void> {
  try {
    await db().from("calendar_connections").update({ ...values, updated_at: new Date().toISOString() }).eq("id", row.id).eq("user_id", row.user_id);
  } catch {
    // bookkeeping only
  }
}

/** Runs after the response when possible, so bookkeeping never slows a page. */
export function later(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** A usable access token: the stored one while it has a minute left, else a fresh one (one refresh at a time per connection). */
export async function accessToken(row: ConnectionRow, force = false): Promise<string> {
  const p = row.provider as OAuthProvider;
  if (!row.refresh_token_enc && !row.access_token_enc) throw new ProviderError("Reconnect this calendar.", "reconnect");
  const fresh = row.access_token_enc && row.token_expires_at && Date.parse(row.token_expires_at) - Date.now() > 60_000;
  if (!force && fresh) return decryptSecret(row.access_token_enc!, row.user_id);
  if (!row.refresh_token_enc) throw new ProviderError("Reconnect this calendar.", "reconnect");

  const inflight = refreshing.get(row.id);
  if (inflight) return inflight;
  const run = (async () => {
    const tokens = await refreshTokens(p, decryptSecret(row.refresh_token_enc!, row.user_id));
    row.access_token_enc = encryptSecret(tokens.accessToken, row.user_id);
    row.token_expires_at = tokens.expiresAt.toISOString();
    const values: Record<string, unknown> = { access_token_enc: row.access_token_enc, token_expires_at: row.token_expires_at };
    // Microsoft hands out a new refresh token each time; keep it, or the next refresh fails.
    if (tokens.refreshToken) {
      row.refresh_token_enc = encryptSecret(tokens.refreshToken, row.user_id);
      values.refresh_token_enc = row.refresh_token_enc;
    }
    await patch(row, values);
    return tokens.accessToken;
  })().finally(() => refreshing.delete(row.id));
  refreshing.set(row.id, run);
  return run;
}

async function fetchOne(row: ConnectionRow, from: ISODate, to: ISODate, tz: string): Promise<CalEvent[]> {
  if (row.provider === "ics") {
    let feed = feeds.get(row.id);
    if (!feed || Date.now() - feed.at > CACHE_TTL_MS) {
      const text = await fetchIcsText(decryptSecret(row.ics_url_enc ?? "", row.user_id));
      feed = { at: Date.now(), events: parseIcs(text) };
      remember(feeds, row.id, feed);
    }
    return expandIcs(feed.events, from, to, tz).map((e) => ({ ...e, id: `${row.id}:${e.id}` }));
  }
  const read = (token: string) =>
    row.provider === "google" ? googleEvents(token, row.id, from, to, tz, row.yearlong_calendar_id) : microsoftEvents(token, row.id, from, to, tz);
  try {
    return await read(await accessToken(row));
  } catch (e) {
    // An access token can be cut off before its stated expiry: one forced refresh, then give up.
    if (e instanceof ProviderError && e.kind === "reconnect" && row.refresh_token_enc) return read(await accessToken(row, true));
    throw e;
  }
}

/** Message and status for a failed read. Messages are fixed text: nothing from the provider's body reaches the page or the logs. */
function classify(e: unknown): { status: ConnStatus; message: string } {
  if (e instanceof ProviderError) return { status: e.kind === "reconnect" ? "needs_reconnect" : "error", message: e.message };
  if (e instanceof IcsError) return { status: "error", message: e.message };
  // Wrong key, or a stored value that no longer decrypts: only reconnecting fixes it.
  if (e instanceof Error && /Unreadable stored secret|Unsupported state|auth/i.test(e.message)) {
    return { status: "needs_reconnect", message: "Stored sign-in could not be read. Reconnect this calendar." };
  }
  return { status: "error", message: "Could not read this calendar." };
}

async function readConnection(row: ConnectionRow, from: ISODate, to: ISODate, tz: string): Promise<{ events: CalEvent[]; problem: ConnStatus | null }> {
  if (row.status === "needs_reconnect" && row.provider !== "ics") return { events: [], problem: "needs_reconnect" };
  const key = `${row.id}|${from}|${to}|${tz}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { events: hit.events, problem: null };

  const lastFail = failures.get(row.id);
  if (lastFail && Date.now() - lastFail < FAIL_BACKOFF_MS) return { events: hit?.events ?? [], problem: "error" };

  try {
    const events = await fetchOne(row, from, to, tz);
    remember(cache, key, { at: Date.now(), events });
    failures.delete(row.id);
    const stale = !row.last_synced_at || Date.now() - Date.parse(row.last_synced_at) > CACHE_TTL_MS;
    if (row.status !== "active" || row.last_error || stale) {
      later(() => patch(row, { status: "active", last_error: null, last_synced_at: new Date().toISOString() }));
    }
    return { events, problem: null };
  } catch (e) {
    const { status, message } = classify(e);
    console.error(`[calendar-connect] ${row.provider} connection ${row.id}: ${message}`);
    remember(failures, row.id, Date.now());
    if (status !== row.status || message !== row.last_error) later(() => patch(row, { status, last_error: message }));
    // Keep showing the last good copy while a calendar is only temporarily down.
    return { events: status === "error" ? hit?.events ?? [] : [], problem: status };
  }
}

/** The signed-in customer's connected events in [from, to], all calendars read in parallel; one failing never breaks the rest. */
export async function getConnectedEvents(
  userId: string, from: ISODate, to: ISODate, tz: string,
): Promise<{ events: CalEvent[]; status: ConnectedStatus | null }> {
  if (!connectFeatureOn()) return { events: [], status: null };
  const rows = await safeRows(userId);
  if (!rows.length) return { events: [], status: null };
  const results = await Promise.allSettled(rows.map((r) => readConnection(r, from, to, tz)));
  const status: ConnectedStatus = { total: rows.length, needsReconnect: 0, failing: 0 };
  const events: CalEvent[] = [];
  results.forEach((r) => {
    if (r.status === "rejected") { status.failing++; return; }
    events.push(...r.value.events);
    if (r.value.problem === "needs_reconnect") status.needsReconnect++;
    else if (r.value.problem) status.failing++;
  });
  return { events, status };
}
