import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { appTimeZone, zoned } from "@/lib/dates";
import { db, must } from "@/lib/supabase";

const TABLES = ["tasks", "goals", "goal_milestones", "habits", "habit_logs", "metrics", "metric_logs", "journal_entries", "weekly_reviews"] as const;

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    let s = typeof v === "object" ? JSON.stringify(v) : String(v);
    // Spreadsheet apps run cells starting with = + - @ as formulas; neutralise them.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}

export async function GET(request: NextRequest) {
  if (!(await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
  const table = request.nextUrl.searchParams.get("table") ?? "tasks";
  const stamp = zoned(new Date(), appTimeZone()).iso;

  if (format === "csv") {
    if (!TABLES.includes(table as (typeof TABLES)[number])) return NextResponse.json({ error: "Unknown table" }, { status: 400 });
    const rows = must<Record<string, unknown>[]>(await db().from(table).select("*").limit(100_000));
    return new NextResponse(toCSV(rows), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="tracker-${table}-${stamp}.csv"`,
      },
    });
  }

  const data: Record<string, unknown> = { exported_at: new Date().toISOString() };
  for (const t of TABLES) data[t] = must(await db().from(t).select("*").limit(100_000));
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="tracker-export-${stamp}.json"`,
    },
  });
}
