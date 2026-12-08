import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createMobileToken } from "@/lib/session";
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from "@/lib/throttle";

export const dynamic = "force-dynamic";

const safeEqual = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Mobile sign-in. `remember: false` gives a 12 hour token; anything else (or absent, for older apps) gives 30 days. Same ID/password and same lockout counters as the web login. */
export async function POST(req: Request) {
  const expectedId = process.env.APP_USER_ID;
  const expectedPassword = process.env.APP_PASSWORD;
  if (!expectedId || !expectedPassword || !process.env.SESSION_SECRET) {
    return NextResponse.json({ error: "Login isn't configured." }, { status: 503 });
  }
  const locked = await loginLockedFor();
  if (locked) return NextResponse.json({ error: "Too many attempts.", retryAfter: locked }, { status: 429 });

  let body: { id?: unknown; password?: unknown; remember?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id.trim().slice(0, 200) : "";
  const password = typeof body.password === "string" ? body.password.slice(0, 500) : "";

  const ok = safeEqual(id, expectedId) && safeEqual(password, expectedPassword);
  if (!ok) {
    const lock = await recordLoginFailure();
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ error: "Wrong ID or password.", retryAfter: lock }, { status: 401 });
  }
  await clearLoginFailures();
  return NextResponse.json(await createMobileToken(body.remember !== false));
}
