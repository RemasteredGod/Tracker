import "server-only";
import { NextResponse } from "next/server";
import { verifyMobileToken } from "./session";

/** Returns a 401 response when the bearer token is missing or invalid, else null. */
export async function mobileGuard(req: Request): Promise<NextResponse | null> {
  if (await verifyMobileToken(req.headers.get("authorization"))) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const bad = (msg = "Bad request.") => NextResponse.json({ error: msg }, { status: 400 });
