"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from "@/lib/throttle";

export interface LoginState {
  error: string | null;
  /** Seconds the form stays locked after a failed attempt. */
  retryAfter: number;
  attempt: number;
  /** Echoed back so the ID field keeps its value after a failed attempt. */
  id?: string;
}

function safeEqual(a: string, b: string): boolean {
  // Hash first so lengths always match and timing doesn't leak length.
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** Only same-site paths. Parsed as a URL so tricks like "/	/evil.com" or "/%5C/evil.com" can't escape. */
function safeNext(value: FormDataEntryValue | null): string {
  const raw = typeof value === "string" ? value : "";
  if (!raw.startsWith("/")) return "/";
  try {
    const base = "https://tracker.invalid";
    const url = new URL(raw, base);
    return url.origin === base ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

const LOCKED = "Too many wrong attempts from this network.";

export async function login(prev: LoginState, formData: FormData): Promise<LoginState> {
  const expectedId = process.env.APP_USER_ID;
  const expectedPassword = process.env.APP_PASSWORD;
  if (!expectedId || !expectedPassword || !process.env.SESSION_SECRET) {
    return { error: "Login isn't configured. Set APP_USER_ID, APP_PASSWORD and SESSION_SECRET.", retryAfter: 0, attempt: prev.attempt + 1 };
  }

  // Locked out: refuse without even checking the password.
  const locked = await loginLockedFor();
  if (locked) return { error: LOCKED, retryAfter: locked, attempt: prev.attempt + 1, id: String(formData.get("id") ?? "") };

  const id = String(formData.get("id") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const idOk = safeEqual(id, expectedId);
  const passwordOk = safeEqual(password, expectedPassword);

  if (!idOk || !passwordOk) {
    // The real limit is server-side (lib/throttle.ts); the form countdown is just a hint.
    const attempt = prev.attempt + 1;
    const lock = await recordLoginFailure();
    await new Promise((r) => setTimeout(r, 800));
    if (lock) return { error: LOCKED, retryAfter: lock, attempt, id };
    return { error: "Wrong ID or password.", retryAfter: Math.min(3 * attempt, 30), attempt, id };
  }
  await clearLoginFailures();

  const remember = formData.get("remember") === "on";
  const { token, maxAge } = await createSessionToken(remember);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    ...(remember ? { maxAge } : {}),
  });
  redirect(safeNext(formData.get("next")));
}
