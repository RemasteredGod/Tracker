import * as SQLite from "expo-sqlite";

/**
 * The phone's copy of the data. Every screen reads from here; the server is only reached by sync.ts.
 * Columns mirror the server tables (see supabase/schema.sql). Arrays and objects are stored as JSON text.
 */
export type Table = "tasks" | "habits" | "habit_logs" | "goals" | "goal_milestones" | "goal_updates" | "weekly_reviews";
export type Row = Record<string, any> & { id: string };

interface Spec { cols: string[]; json: string[]; bool: string[] }
const base = ["id", "created_at", "updated_at"];
export const SPECS: Record<Table, Spec> = {
  tasks: { cols: [...base, "title", "notes", "due_date", "due_time", "priority", "status", "tags", "goal_id", "parent_id", "recurrence", "sort_order", "reminder_offset", "completed_at"], json: ["tags"], bool: [] },
  habits: { cols: [...base, "name", "short_name", "days", "target_per_week", "archived", "sort_order"], json: ["days"], bool: ["archived"] },
  habit_logs: { cols: [...base, "habit_id", "date"], json: [], bool: [] },
  goals: { cols: [...base, "title", "description", "category", "type", "target_value", "current_value", "unit", "timeframe", "target_date", "status", "started_at", "completed_at", "reflection"], json: [], bool: [] },
  goal_milestones: { cols: [...base, "goal_id", "title", "done", "sort_order", "done_at"], json: [], bool: ["done"] },
  goal_updates: { cols: [...base, "goal_id", "value", "delta", "note"], json: [], bool: [] },
  weekly_reviews: { cols: [...base, "week_start", "reflection", "summary_json"], json: ["summary_json"], bool: [] },
};
export const TABLES = Object.keys(SPECS) as Table[];

let opened: Promise<SQLite.SQLiteDatabase> | null = null;

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync("reachify.db");
  await db.execAsync("PRAGMA journal_mode = WAL;");
  const ddl = TABLES.map((t) => `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY NOT NULL, ${SPECS[t].cols.slice(1).join(", ")});`).join("\n");
  await db.execAsync(`${ddl}
CREATE UNIQUE INDEX IF NOT EXISTS habit_logs_day ON habit_logs(habit_id, date);
CREATE INDEX IF NOT EXISTS tasks_due ON tasks(due_date);
CREATE INDEX IF NOT EXISTS tasks_goal ON tasks(goal_id);
CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT NOT NULL, tbl TEXT NOT NULL, row_id TEXT NOT NULL, kind TEXT NOT NULL,
  base_updated_at TEXT, base_fields TEXT NOT NULL DEFAULT '{}', fields TEXT NOT NULL DEFAULT '{}', inflight INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
CREATE TABLE IF NOT EXISTS conflicts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_id TEXT NOT NULL, label TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL
);`);
  // An outbox row left "in flight" by a crash was never confirmed: send it again (the server de-duplicates by op_id).
  await db.runAsync("UPDATE outbox SET inflight = 0");
  return db;
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!opened) opened = open().catch((e) => { opened = null; throw e; });
  return opened;
}

export const decode = (t: Table, r: Record<string, any> | null): Row | null => {
  if (!r) return null;
  const s = SPECS[t];
  const out: Record<string, any> = { ...r };
  for (const c of s.json) if (typeof out[c] === "string") { try { out[c] = JSON.parse(out[c]); } catch { out[c] = null; } }
  for (const c of s.bool) out[c] = out[c] === 1 || out[c] === true || out[c] === "1";
  return out as Row;
};
const encodeValue = (t: Table, col: string, v: unknown) => {
  if (v === undefined || v === null) return null;
  if (SPECS[t].json.includes(col)) return JSON.stringify(v);
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "object") return JSON.stringify(v);
  return v as string | number;
};

export async function getRow(t: Table, id: string): Promise<Row | null> {
  const db = await getDb();
  return decode(t, await db.getFirstAsync<Record<string, any>>(`SELECT * FROM ${t} WHERE id = ?`, [id]));
}
export async function listRows(t: Table, where = "", params: (string | number)[] = []): Promise<Row[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Record<string, any>>(`SELECT * FROM ${t} ${where}`, params);
  return rows.map((r) => decode(t, r)!);
}

/** Insert or replace whole rows. Unknown columns in `row` are ignored. */
export async function putRow(t: Table, row: Record<string, any>): Promise<void> {
  const db = await getDb();
  const cols = SPECS[t].cols;
  if (t === "habit_logs") await db.runAsync("DELETE FROM habit_logs WHERE habit_id = ? AND date = ? AND id <> ?", [row.habit_id, row.date, row.id]);
  await db.runAsync(`INSERT OR REPLACE INTO ${t} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, cols.map((c) => encodeValue(t, c, row[c])));
}

export async function removeRow(t: Table, id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM ${t} WHERE id = ?`, [id]);
  // Same cascades as the server's foreign keys.
  if (t === "tasks") await db.runAsync("DELETE FROM tasks WHERE parent_id = ?", [id]);
  if (t === "habits") await db.runAsync("DELETE FROM habit_logs WHERE habit_id = ?", [id]);
  if (t === "goals") {
    await db.runAsync("DELETE FROM goal_milestones WHERE goal_id = ?", [id]);
    await db.runAsync("DELETE FROM goal_updates WHERE goal_id = ?", [id]);
    await db.runAsync("UPDATE tasks SET goal_id = NULL WHERE goal_id = ?", [id]);
  }
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: string | null }>("SELECT value FROM sync_meta WHERE key = ?", [key]))?.value ?? null;
}
export async function setMeta(key: string, value: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync("INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)", [key, value]);
}

/** Sign-out: every row, the outbox, the cursor and the conflict list. */
export async function wipeLocalData(): Promise<void> {
  const db = await getDb();
  for (const t of [...TABLES, "outbox", "sync_meta", "conflicts"]) await db.runAsync(`DELETE FROM ${t}`);
  notifyWiped();
}

// Listeners told that everything was wiped, so the sync engine can reset its in-memory state.
const wipeListeners = new Set<() => void>();
export const onWipe = (fn: () => void) => { wipeListeners.add(fn); return () => { wipeListeners.delete(fn); }; };
const notifyWiped = () => wipeListeners.forEach((f) => f());
