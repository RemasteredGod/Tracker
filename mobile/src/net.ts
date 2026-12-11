import * as SecureStore from "expo-secure-store";
import { wipeLocalData } from "./local/db";
import { safeFileName, wipeExportFiles } from "./exports";

// https only: Android blocks cleartext traffic in release builds.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://www.useyearlong.com";
const SESSION_KEY = "reachify_session";

/** A request gets 10 s. Slower than that, or a 5xx, reads as a server problem, never as "No connection". */
const REQUEST_TIMEOUT_MS = 10000;
export const SERVER_SLOW = "Server did not answer. Try again.";

export class AuthError extends Error {}
/** The server answered with an error. `retryAfter` is the lockout in seconds, when the login route sends one. */
export class ApiError extends Error {
  constructor(message: string, readonly retryAfter?: number, readonly status?: number) { super(message); }
}
/** No answer from the server (offline, timeout, DNS). */
export class OfflineError extends Error {}

export const getSession = () => SecureStore.getItemAsync(SESSION_KEY);

/** Explicit sign-out: removes the token and wipes the phone's database (tasks, outbox, everything). */
export const clearSession = async () => {
  wipeExportFiles();
  await wipeLocalData().catch(() => {});
  await SecureStore.deleteItemAsync(SESSION_KEY);
};

/** Session expired (401): only the token goes. Unsent changes stay in the outbox and are sent after the next sign-in. */
const dropToken = () => SecureStore.deleteItemAsync(SESSION_KEY);

export async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const stored = await getSession();
    if (!stored) throw new AuthError("Signed out");
    headers.Authorization = `Bearer ${stored}`;
  }
  let res: Response;
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, REQUEST_TIMEOUT_MS);
  try {
    res = await fetch(`${API_URL}/api/mobile${path}`, { ...init, headers, signal: ctl.signal });
  } catch {
    // Only a fetch that never reached the server is "offline". A request that ran out of time is the server's problem.
    if (timedOut) throw new ApiError(SERVER_SLOW, undefined, 0);
    throw new OfflineError("No connection. Check your internet and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && auth) {
    await dropToken();
    throw new AuthError("Session expired");
  }
  const data = (await res.json().catch(() => null)) ?? {};
  if (res.status >= 500) throw new ApiError(SERVER_SLOW, undefined, res.status);
  if (!res.ok) {
    const wait = typeof data.retryAfter === "number" && data.retryAfter > 0 ? Math.ceil(data.retryAfter) : undefined;
    throw new ApiError(String(data.error ?? `Request failed (${res.status})`).slice(0, 200), wait, res.status);
  }
  return data as T;
}
export const send = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export async function login(id: string, password: string, remember = true): Promise<void> {
  const res = await call<{ token: string }>("/login", send("POST", { id, password, remember }), false);
  await SecureStore.setItemAsync(SESSION_KEY, res.token);
}

/** Download an export as text. Returns the file name the server chose and its content. Needs a connection. */
export async function fetchExport(format: "json" | "csv", table?: string): Promise<{ filename: string; text: string }> {
  const stored = await getSession();
  if (!stored) throw new AuthError("Signed out");
  const q = format === "csv" ? `?format=csv&table=${encodeURIComponent(table ?? "tasks")}` : "?format=json";
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/mobile/export${q}`, { headers: { Authorization: `Bearer ${stored}` } });
  } catch {
    throw new OfflineError("No connection. Check your internet and try again.");
  }
  if (res.status === 401) { await dropToken(); throw new AuthError("Session expired"); }
  if (!res.ok) throw new ApiError(`Export failed (${res.status})`, undefined, res.status);
  return { filename: safeFileName(res.headers.get("x-filename") ?? "", `yearlong-export.${format}`), text: await res.text() };
}
