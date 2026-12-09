import { useSyncExternalStore } from "react";
import { decode, getDb, getRow, putRow, removeRow, SPECS, type Row, type Table } from "./db";

/** A counter that goes up whenever local data changes (a local edit or a sync), so screens read again. */
let version = 0;
const listeners = new Set<() => void>();
export const bumpData = () => { version++; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useDataVersion = () => useSyncExternalStore(subscribe, () => version, () => version);

/** Set by sync.ts: called after every local change so a push is scheduled (debounced 2 s). */
let onChange: () => void = () => {};
export const setChangeHandler = (f: () => void) => { onChange = f; };

/** Random v4 UUID. Ids are not secrets, so Math.random is enough (no crypto module needed). */
export function uuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export interface OutboxOp {
  seq: number; op_id: string; tbl: Table; row_id: string; kind: "insert" | "update" | "delete";
  base_updated_at: string | null; base_fields: Record<string, unknown>; fields: Record<string, unknown>; inflight: number;
}
type OutboxRaw = Omit<OutboxOp, "base_fields" | "fields"> & { base_fields: string; fields: string };
const parseOp = (r: OutboxRaw): OutboxOp => ({ ...r, base_fields: JSON.parse(r.base_fields || "{}"), fields: JSON.parse(r.fields || "{}") });

export async function pendingOps(limit = 100): Promise<OutboxOp[]> {
  const db = await getDb();
  return (await db.getAllAsync<OutboxRaw>("SELECT * FROM outbox ORDER BY seq LIMIT ?", [limit])).map(parseOp);
}
export async function pendingCount(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM outbox"))?.n ?? 0;
}
export async function opsForRow(t: Table, id: string): Promise<OutboxOp[]> {
  const db = await getDb();
  return (await db.getAllAsync<OutboxRaw>("SELECT * FROM outbox WHERE tbl = ? AND row_id = ? ORDER BY seq", [t, id])).map(parseOp);
}

/** Puts a row's still-unsent edits on top of a row that just came from the server, so the screen keeps what the user typed. */
export async function overlay(t: Table, row: Row): Promise<Row> {
  const out = { ...row };
  for (const op of await opsForRow(t, row.id)) if (op.kind !== "delete") Object.assign(out, op.fields);
  return out;
}

const pick = (t: Table, f: Record<string, unknown>) => Object.fromEntries(Object.entries(f).filter(([k]) => SPECS[t].cols.includes(k) && !["id", "created_at", "updated_at"].includes(k)));

/** Adds an operation, merging it into an unsent one for the same row (one outbox entry per row is enough). */
async function enqueue(t: Table, id: string, kind: OutboxOp["kind"], fields: Record<string, unknown>, baseFields: Record<string, unknown>, baseUpdatedAt: string | null) {
  const db = await getDb();
  const last = (await opsForRow(t, id)).filter((o) => !o.inflight).at(-1);
  if (last && last.kind === "insert" && kind === "update") {
    await db.runAsync("UPDATE outbox SET fields = ? WHERE seq = ?", [JSON.stringify({ ...last.fields, ...fields }), last.seq]);
  } else if (last && last.kind === "insert" && kind === "delete") {
    await db.runAsync("DELETE FROM outbox WHERE seq = ?", [last.seq]); // never reached the server: nothing to tell it
  } else if (last && last.kind === "update" && kind === "update") {
    const keepBase = { ...baseFields, ...last.base_fields }; // the oldest known server value of each field stays
    await db.runAsync("UPDATE outbox SET fields = ?, base_fields = ? WHERE seq = ?", [JSON.stringify({ ...last.fields, ...fields }), JSON.stringify(keepBase), last.seq]);
  } else if (last && last.kind === "update" && kind === "delete") {
    await db.runAsync("UPDATE outbox SET kind = 'delete', fields = '{}', base_fields = '{}' WHERE seq = ?", [last.seq]);
  } else {
    await db.runAsync(
      "INSERT INTO outbox (op_id, tbl, row_id, kind, base_updated_at, base_fields, fields, inflight, created_at) VALUES (?,?,?,?,?,?,?,0,?)",
      [uuid(), t, id, kind, baseUpdatedAt, JSON.stringify(baseFields), JSON.stringify(fields), new Date().toISOString()],
    );
  }
}

const finish = () => { bumpData(); onChange(); };

/** New row on the phone. The id is made here, so the server keeps it and nothing needs re-mapping. */
export async function localInsert(t: Table, fields: Record<string, unknown>, id = uuid()): Promise<Row> {
  const now = new Date().toISOString();
  const clean = pick(t, fields);
  const row = { ...clean, id, created_at: now, updated_at: now } as Row;
  await putRow(t, row);
  await enqueue(t, id, "insert", clean, {}, null);
  finish();
  return (await getRow(t, id))!;
}

/** Edit on the phone: the row changes now; the change waits in the outbox. */
export async function localUpdate(t: Table, id: string, fields: Record<string, unknown>): Promise<Row | null> {
  const cur = await getRow(t, id);
  if (!cur) return null;
  const clean = pick(t, fields);
  const baseFields = Object.fromEntries(Object.keys(clean).map((k) => [k, cur[k] ?? null]));
  await putRow(t, { ...cur, ...clean });
  await enqueue(t, id, "update", clean, baseFields, cur.updated_at ?? null);
  finish();
  return await getRow(t, id);
}

export async function localDelete(t: Table, id: string): Promise<void> {
  const cur = await getRow(t, id);
  if (!cur) return;
  await removeRow(t, id);
  await enqueue(t, id, "delete", {}, {}, cur.updated_at ?? null);
  finish();
}

export const dbRows = async <T = Row>(sql: string, params: (string | number)[] = []): Promise<T[]> => (await getDb()).getAllAsync<T>(sql, params);
export { decode };
