import "server-only";
import { addDays, type ISODate } from "./dates";
import type { CalEvent } from "./calendar";
import { allDayEvent, timedEvent } from "./ics-expand";
import { siteUrl } from "./email";

/**
 * Google Calendar and Microsoft (Outlook) over OAuth 2.0, read-only. Every response is read defensively:
 * a missing field or an unexpected shape drops that event or turns into a ProviderError, never a crash.
 */

export type OAuthProvider = "google" | "microsoft";

export const PROVIDER_NAMES: Record<OAuthProvider, string> = { google: "Google Calendar", microsoft: "Outlook" };

/** `reconnect`: the grant is gone (revoked, expired, password changed). `temporary`: try again later. */
export class ProviderError extends Error {
  constructor(message: string, readonly kind: "reconnect" | "temporary") {
    super(message);
  }
}

const TIMEOUT_MS = 8000;
const MAX_EVENTS_PER_CALENDAR = 1000;

interface Config {
  authUrl: string;
  tokenUrl: string;
  scope: string;
  clientId: string;
  clientSecret: string;
}

/** Null when the owner has not set the provider's client id and secret: the button then says "not available yet". */
export function providerConfig(p: OAuthProvider): Config | null {
  const env = process.env;
  const clientId = (p === "google" ? env.GOOGLE_CALENDAR_CLIENT_ID : env.MS_CALENDAR_CLIENT_ID)?.trim();
  const clientSecret = (p === "google" ? env.GOOGLE_CALENDAR_CLIENT_SECRET : env.MS_CALENDAR_CLIENT_SECRET)?.trim();
  if (!clientId || !clientSecret) return null;
  return p === "google"
    ? {
        authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        tokenUrl: "https://oauth2.googleapis.com/token",
        // Read every calendar; write only to calendars this app created (the "Yearlong" calendar).
        scope: "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.app.created",
        clientId, clientSecret,
      }
    : {
        authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
        tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
        // openid + email only tell us which address connected; the only data permission is Calendars.Read.
        scope: "openid email offline_access Calendars.Read",
        clientId, clientSecret,
      };
}

/** Hosts that may start a connection: the site's own address and its www / apex pair. Never an arbitrary Host header. */
function allowedHosts(): Set<string> {
  const hosts = new Set(["useyearlong.com", "www.useyearlong.com"]);
  try { hosts.add(new URL(siteUrl()).host); } catch { /* keep the fixed pair */ }
  return hosts;
}

/** https://host of this request when it is one of the allowed hosts, else the configured site address. */
export function requestOrigin(req: Request): string {
  const fwd = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const host = (fwd || req.headers.get("host") || "").toLowerCase();
  if (host && allowedHosts().has(host)) {
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
    return `${local ? "http" : "https"}://${host}`;
  }
  return siteUrl();
}

/** The redirect URI registered with Google and Azure: `<origin>/api/calendar/<provider>/callback`. */
export function redirectUri(p: OAuthProvider, origin: string): string {
  return `${origin}/api/calendar/${p}/callback`;
}

export function authorizeUrl(p: OAuthProvider, redirect: string, state: string, challenge: string): string | null {
  const cfg = providerConfig(p);
  if (!cfg) return null;
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: cfg.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (p === "google") {
    q.set("access_type", "offline"); // a refresh token
    q.set("prompt", "consent");       // Google only sends the refresh token on a fresh consent
  } else {
    q.set("response_mode", "query");
    q.set("prompt", "select_account");
  }
  return `${cfg.authUrl}?${q}`;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
  scope: string | null;
  idToken: string | null;
}

async function tokenRequest(p: OAuthProvider, body: Record<string, string>): Promise<Tokens> {
  const cfg = providerConfig(p);
  if (!cfg) throw new ProviderError("Calendar sign-in is not set up.", "temporary");
  let res: Response;
  try {
    res = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ProviderError(`${PROVIDER_NAMES[p]} did not answer.`, "temporary");
  }
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) {
    // invalid_grant: the refresh token was revoked, expired or the password changed. Needs the customer.
    const code = typeof json?.error === "string" ? json.error : "";
    const grantGone = code === "invalid_grant" || code === "invalid_client" || code === "unauthorized_client" || res.status === 400 || res.status === 401;
    throw new ProviderError(
      grantGone ? `${PROVIDER_NAMES[p]} access was removed or expired.` : `${PROVIDER_NAMES[p]} returned ${res.status}.`,
      grantGone ? "reconnect" : "temporary",
    );
  }
  const access = typeof json.access_token === "string" ? json.access_token : null;
  if (!access) throw new ProviderError(`${PROVIDER_NAMES[p]} sent no access token.`, "temporary");
  const expiresIn = typeof json.expires_in === "number" && json.expires_in > 0 ? json.expires_in : 3600;
  return {
    accessToken: access,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : null,
    expiresAt: new Date(Date.now() + expiresIn * 1000),
    scope: typeof json.scope === "string" ? json.scope : null,
    idToken: typeof json.id_token === "string" ? json.id_token : null,
  };
}

export function exchangeCode(p: OAuthProvider, code: string, verifier: string, redirect: string): Promise<Tokens> {
  return tokenRequest(p, { grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
}

export function refreshTokens(p: OAuthProvider, refreshToken: string): Promise<Tokens> {
  return tokenRequest(p, { grant_type: "refresh_token", refresh_token: refreshToken });
}

/** Asks Google to cancel the grant. Microsoft has no such call for a web app: the customer removes it in their Microsoft account. Never throws. */
export async function revokeGrant(p: OAuthProvider, token: string | null): Promise<void> {
  if (p !== "google" || !token) return;
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // Disconnecting still deletes our copy of the tokens.
  }
}

// ── Who connected ────────────────────────────────────────────────────────────

/** The email claim of an id token we just received from the provider's token endpoint over TLS. Only used as a label. */
export function emailFromIdToken(idToken: string | null): string | null {
  try {
    const payload = JSON.parse(Buffer.from(idToken?.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
    const mail = payload.email ?? payload.preferred_username;
    return typeof mail === "string" && mail.length <= 320 ? mail.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** For Google, the id of the primary calendar is the account's email address. */
export async function googleAccountEmail(accessToken: string): Promise<string | null> {
  const json = await getJson("google", "https://www.googleapis.com/calendar/v3/calendars/primary", accessToken);
  return typeof json?.id === "string" && json.id.includes("@") && json.id.length <= 320 ? json.id.toLowerCase() : null;
}

// ── Reading events ───────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

async function getJson(p: OAuthProvider, url: string, accessToken: string, headers: Record<string, string> = {}): Promise<Json | null> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json", ...headers },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ProviderError(`${PROVIDER_NAMES[p]} did not answer.`, "temporary");
  }
  if (res.status === 401) throw new ProviderError(`${PROVIDER_NAMES[p]} access expired.`, "reconnect");
  if (res.status === 403) {
    // 403 can also be a rate limit; Google says so in the body.
    const body = await res.text().catch(() => "");
    if (/rateLimit|quotaExceeded|userRateLimit/i.test(body)) throw new ProviderError(`${PROVIDER_NAMES[p]} is busy, try later.`, "temporary");
    throw new ProviderError(`${PROVIDER_NAMES[p]} no longer allows reading this calendar.`, "reconnect");
  }
  if (res.status === 404) return null; // a calendar that was deleted: nothing to show
  if (!res.ok) throw new ProviderError(`${PROVIDER_NAMES[p]} returned ${res.status}.`, "temporary");
  const json = await res.json().catch(() => null);
  return json && typeof json === "object" && !Array.isArray(json) ? (json as Json) : null;
}

const str = (v: unknown, max = 500): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const isDay = (v: unknown): v is ISODate => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Window for provider queries: a day of slack each side so time zones cannot cut an event off. */
function window(fromISO: ISODate, toISO: ISODate): { min: string; max: string } {
  return { min: `${addDays(fromISO, -1)}T00:00:00Z`, max: `${addDays(toISO, 2)}T00:00:00Z` };
}

function inRange(ev: CalEvent, fromISO: ISODate, toISO: ISODate): boolean {
  return ev.endISO >= fromISO && ev.startISO <= toISO;
}

export async function googleEvents(
  accessToken: string, connectionId: string, fromISO: ISODate, toISO: ISODate, tz: string, skipCalendarId: string | null = null,
): Promise<CalEvent[]> {
  const base = "https://www.googleapis.com/calendar/v3";
  // The customer's calendars that are switched on in Google (at most 8), each read in parallel.
  const list = await getJson("google", `${base}/users/me/calendarList?minAccessRole=reader&maxResults=50&fields=items(id,selected,primary)`, accessToken);
  const ids = (Array.isArray(list?.items) ? list.items : [])
    .map(obj)
    // The Yearlong calendar holds our own items, which the app already shows: skip it to avoid doubles.
    .filter((c): c is Json => !!c && (c.selected === true || c.primary === true) && typeof c.id === "string" && c.id !== skipCalendarId)
    .map((c) => c.id as string)
    .slice(0, 8);
  if (!ids.length) ids.push("primary");

  const { min, max } = window(fromISO, toISO);
  const perCalendar = await Promise.allSettled(ids.map(async (calId, ci) => {
    const out: CalEvent[] = [];
    let pageToken = "";
    for (let page = 0; page < 5 && out.length < MAX_EVENTS_PER_CALENDAR; page++) {
      const q = new URLSearchParams({ timeMin: min, timeMax: max, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      if (pageToken) q.set("pageToken", pageToken);
      const json = await getJson("google", `${base}/calendars/${encodeURIComponent(calId)}/events?${q}`, accessToken);
      for (const raw of Array.isArray(json?.items) ? json.items : []) {
        const item = obj(raw);
        if (!item || item.status === "cancelled") continue;
        const start = obj(item.start), end = obj(item.end);
        const id = `${connectionId}:${ci}:${str(item.id, 200) ?? out.length}`;
        const title = str(item.summary, 300) ?? "(no title)";
        const location = str(item.location, 300);
        let ev: CalEvent | null = null;
        if (isDay(start?.date)) {
          ev = allDayEvent(id, title, location, start.date, isDay(end?.date) ? end.date : null);
        } else if (typeof start?.dateTime === "string" && !Number.isNaN(Date.parse(start.dateTime))) {
          const endDate = typeof end?.dateTime === "string" && !Number.isNaN(Date.parse(end.dateTime)) ? new Date(end.dateTime) : null;
          ev = timedEvent(id, title, location, new Date(start.dateTime), endDate, tz);
        }
        if (ev && inRange(ev, fromISO, toISO)) out.push(ev);
      }
      pageToken = str(json?.nextPageToken, 2000) ?? "";
      if (!pageToken) break;
    }
    return out;
  }));
  // A reconnect-class error on any calendar is the whole connection's problem; others are skipped.
  const failed = perCalendar.find((r): r is PromiseRejectedResult => r.status === "rejected" && r.reason instanceof ProviderError && r.reason.kind === "reconnect");
  if (failed) throw failed.reason;
  const ok = perCalendar.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!ok.length && perCalendar.length && perCalendar.every((r) => r.status === "rejected")) throw (perCalendar[0] as PromiseRejectedResult).reason;
  return ok;
}

export async function microsoftEvents(accessToken: string, connectionId: string, fromISO: ISODate, toISO: ISODate, tz: string): Promise<CalEvent[]> {
  const { min, max } = window(fromISO, toISO);
  const q = new URLSearchParams({
    startDateTime: min, endDateTime: max, $top: "100",
    $select: "id,subject,location,start,end,isAllDay,isCancelled",
    $orderby: "start/dateTime",
  });
  let url: string | null = `https://graph.microsoft.com/v1.0/me/calendarView?${q}`;
  const out: CalEvent[] = [];
  for (let page = 0; url && page < 10 && out.length < MAX_EVENTS_PER_CALENDAR * 2; page++) {
    // Ask for UTC so the date-times below are unambiguous.
    const json: Json | null = await getJson("microsoft", url, accessToken, { prefer: 'outlook.timezone="UTC"' });
    for (const raw of Array.isArray(json?.value) ? json.value : []) {
      const item = obj(raw);
      if (!item || item.isCancelled === true) continue;
      const start = str(obj(item.start)?.dateTime, 40), end = str(obj(item.end)?.dateTime, 40);
      if (!start) continue;
      const id = `${connectionId}:${str(item.id, 200) ?? out.length}`;
      const title = str(item.subject, 300) ?? "(no title)";
      const location = str(obj(item.location)?.displayName, 300);
      let ev: CalEvent | null = null;
      if (item.isAllDay === true) {
        const s = start.slice(0, 10);
        if (isDay(s)) ev = allDayEvent(id, title, location, s, end && isDay(end.slice(0, 10)) ? end.slice(0, 10) : null);
      } else {
        const s = Date.parse(`${start.replace(/\.\d+$/, "")}Z`);
        const e = end ? Date.parse(`${end.replace(/\.\d+$/, "")}Z`) : NaN;
        if (!Number.isNaN(s)) ev = timedEvent(id, title, location, new Date(s), Number.isNaN(e) ? null : new Date(e), tz);
      }
      if (ev && inRange(ev, fromISO, toISO)) out.push(ev);
    }
    const next: string | null = str(json?.["@odata.nextLink"], 4000);
    // Only follow links that stay on Microsoft Graph (the token must not be sent anywhere else).
    url = next && next.startsWith("https://graph.microsoft.com/") ? next : null;
  }
  return out;
}

/** Cookie that carries the sealed state of a sign-in in progress (start -> callback). */
export const OAUTH_COOKIE = "yl_cal_oauth";

/** Deletes a calendar this app created (only possible for those, with calendar.app.created). Never throws on 404. */
export async function deleteGoogleCalendar(accessToken: string, calendarId: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new ProviderError(`Google Calendar returned ${res.status}.`, "temporary");
}
