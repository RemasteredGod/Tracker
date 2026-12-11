import "server-only";
import { appTimeZone, zoned } from "./dates";
import { allRows } from "./supabase";
import { udb } from "./tenant";

export const EXPORT_TABLES = ["tasks", "goals", "goal_milestones", "goal_updates", "habits", "habit_logs", "metrics", "metric_logs", "journal_entries", "weekly_reviews"] as const;

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    let s = typeof v === "object" ? JSON.stringify(v) : String(v);
    // Spreadsheet apps run text cells starting with = + - @ as formulas; neutralise them. Real numbers (a negative delta) stay numbers.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}

/** Shared by the web export route and the mobile one. Returns an error string for an unknown table. */
export async function buildExport(format: "json" | "csv", table: string): Promise<{ body: string; contentType: string; filename: string } | string> {
  const stamp = zoned(new Date(), appTimeZone()).iso;
  if (format === "csv") {
    if (!EXPORT_TABLES.includes(table as (typeof EXPORT_TABLES)[number])) return "Unknown table";
    const rows = await allRows<Record<string, unknown>>(() => udb().from(table as (typeof EXPORT_TABLES)[number]).select("*"));
    return { body: toCSV(rows), contentType: "text/csv; charset=utf-8", filename: `yearlong-${table}-${stamp}.csv` };
  }
  const data: Record<string, unknown> = { exported_at: new Date().toISOString() };
  for (const t of EXPORT_TABLES) data[t] = await allRows(() => udb().from(t).select("*"));
  return { body: JSON.stringify(data, null, 2), contentType: "application/json; charset=utf-8", filename: `yearlong-export-${stamp}.json` };
}
