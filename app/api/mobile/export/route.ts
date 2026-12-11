import { enterAs, ownerCtx } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { buildExport } from "@/lib/export";
import { mobileGuard } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

/** Same files as the web export. ?format=json (all tables) | csv&table=tasks|goals|... Returns the file as the body. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const p = new URL(req.url).searchParams;
  const out = await buildExport(p.get("format") === "csv" ? "csv" : "json", p.get("table") ?? "tasks");
  if (typeof out === "string") return NextResponse.json({ error: out }, { status: 400 });
  return new NextResponse(out.body, { headers: { "content-type": out.contentType, "x-filename": out.filename } });
}
