import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { buildExport } from "@/lib/export";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function GET(request: NextRequest) {
  if (!(await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
  const out = await buildExport(format, request.nextUrl.searchParams.get("table") ?? "tasks");
  if (typeof out === "string") return NextResponse.json({ error: out }, { status: 400 });
  return new NextResponse(out.body, {
    headers: { "content-type": out.contentType, "content-disposition": `attachment; filename="${out.filename}"` },
  });
}
