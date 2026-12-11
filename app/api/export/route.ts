import { NextResponse, type NextRequest } from "next/server";
import { buildExport } from "@/lib/export";
import { enterAs, resolveUser } from "@/lib/tenant";

/** Downloads the signed-in account's own data, and nobody else's. */
export async function GET(request: NextRequest) {
  const who = await resolveUser();
  if (who.kind !== "user") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  enterAs(who.ctx);
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
  const out = await buildExport(format, request.nextUrl.searchParams.get("table") ?? "tasks");
  if (typeof out === "string") return NextResponse.json({ error: out }, { status: 400 });
  return new NextResponse(out.body, {
    headers: { "content-type": out.contentType, "content-disposition": `attachment; filename="${out.filename}"` },
  });
}
