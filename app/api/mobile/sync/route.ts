import { NextResponse } from "next/server";
import { queueCalendarPush } from "@/lib/calendar-push";
import { completeGoalIfDone } from "@/lib/goal-complete";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { isSyncTable, mayDelete, mergeUpdate, pickFields, SYNC_TABLES, type SyncTable } from "@/lib/sync-merge";
import { allRows, must, SetupError } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { cleanTaskPatch, setTaskDoneRow, UUID, type TaskPatch } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

/** The cursor trails server time by this much, so a row committed late (slow transaction) is still picked up. Re-reading a row is harmless. */
const CURSOR_OVERLAP_MS = 5000;
const MAX_OPS = 100;
const TABLES = Object.keys(SYNC_TABLES) as SyncTable[];
type Row = Record<string, unknown> & { id: string; updated_at?: string | null };

/**
 * GET /api/mobile/sync?since=<cursor>
 * Every row changed since the cursor (no cursor = full snapshot), the ids deleted since, and the next cursor.
 */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const since = new URL(req.url).searchParams.get("since");
  if (since && Number.isNaN(Date.parse(since))) return bad("Bad cursor.");
  const cursor = new Date(Date.now() - CURSOR_OVERLAP_MS).toISOString();
  try {
    const sb = udb();
    const [lists, tombs] = await Promise.all([
      Promise.all(TABLES.map((t) => allRows<Row>(() => (since ? sb.from(t).select("*").gte("updated_at", since) : sb.from(t).select("*"))))),
      since
        ? sb.from("sync_tombstones").select("table_name,row_id").gte("deleted_at", since).then(must<{ table_name: string; row_id: string }[]>)
        : Promise.resolve([] as { table_name: string; row_id: string }[]),
    ]);
    const tables = Object.fromEntries(TABLES.map((t, i) => [t, lists[i]]));
    const deleted = tombs.filter((d) => isSyncTable(d.table_name)).map((d) => ({ table: d.table_name, id: d.row_id }));
    return NextResponse.json({ cursor, full: !since, tables, deleted });
  } catch (e) {
    return setupProblem(e);
  }
}

interface Op {
  op_id: string;
  table: SyncTable;
  id: string;
  kind: "insert" | "update" | "delete";
  base_updated_at: string | null;
  /** Values of the changed fields when the phone last got them from the server. */
  base_fields: Record<string, unknown>;
  fields: Record<string, unknown>;
}
type OpResult = { op_id: string; status: "applied" | "conflict" | "rejected"; row: Row | null; dropped?: string[]; reason?: string };

/**
 * POST /api/mobile/sync  { ops: Op[] }
 * Applies the phone's outbox in order. Idempotent by op_id. The row in each result is the server's truth.
 */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const body = await readJson(req);
  if (!body || !Array.isArray(body.ops)) return bad("ops is required.");
  if (body.ops.length > MAX_OPS) return bad(`At most ${MAX_OPS} operations per request.`);
  const results: OpResult[] = [];
  try {
    for (const raw of body.ops) {
      const op = parseOp(raw);
      if (typeof op === "string") { results.push({ op_id: String((raw as { op_id?: unknown })?.op_id ?? ""), status: "rejected", row: null, reason: op }); continue; }
      const seen = await udb().from("sync_ops").select("result").eq("op_id", op.op_id).maybeSingle();
      if (seen.data?.result) { results.push(seen.data.result as OpResult); continue; }
      let result: OpResult;
      try {
        result = await applyOp(op);
      } catch (e) {
        if (e instanceof SetupError) throw e;
        result = { op_id: op.op_id, status: "rejected", row: null, reason: e instanceof Error ? e.message.slice(0, 200) : "Rejected." };
      }
      await udb().from("sync_ops").insert({ op_id: op.op_id, result }); // a failed log write only costs a re-apply, which is idempotent
      results.push(result);
    }
  } catch (e) {
    return setupProblem(e);
  }
  if (results.some((r) => r.status !== "rejected")) queueCalendarPush();
  return NextResponse.json({ results });
}

function setupProblem(e: unknown) {
  const msg = e instanceof Error ? e.message : "Sync failed.";
  // A missing column or table means supabase/migrations/20261209_offline_sync.sql has not been run.
  const missing = e instanceof SetupError || /updated_at|sync_tombstones|sync_ops|does not exist/i.test(msg);
  return NextResponse.json({ error: missing ? "Sync is not set up on the server yet (run the offline sync migration)." : "Sync failed." }, { status: missing ? 503 : 500 });
}

function parseOp(raw: unknown): Op | string {
  if (typeof raw !== "object" || raw === null) return "Bad operation.";
  const o = raw as Record<string, unknown>;
  if (typeof o.op_id !== "string" || !o.op_id || o.op_id.length > 100) return "Bad op_id.";
  if (!isSyncTable(o.table)) return "Unknown table.";
  if (typeof o.id !== "string" || !UUID.test(o.id)) return "Bad id.";
  if (o.kind !== "insert" && o.kind !== "update" && o.kind !== "delete") return "Bad kind.";
  const obj = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  return {
    op_id: o.op_id, table: o.table, id: o.id, kind: o.kind,
    base_updated_at: typeof o.base_updated_at === "string" && !Number.isNaN(Date.parse(o.base_updated_at)) ? o.base_updated_at : null,
    base_fields: obj(o.base_fields), fields: pickFields(o.table, o.fields),
  };
}

async function getRow(table: SyncTable, id: string): Promise<Row | null> {
  return (must<Row | null>(await udb().from(table).select("*").eq("id", id).maybeSingle()));
}

/** Column values for a write. Tasks go through the same validation as every other task write. */
function cleanValues(table: SyncTable, fields: Record<string, unknown>, currentDue?: string | null): Record<string, unknown> {
  if (table !== "tasks") return fields;
  const { parent_id, status, ...rest } = fields; // status is applied by setTaskDoneRow so repeating tasks spawn their next copy
  void status;
  const out = cleanTaskPatch(rest as TaskPatch, currentDue);
  if (parent_id !== undefined) out.parent_id = typeof parent_id === "string" && UUID.test(parent_id) ? parent_id : null;
  return out;
}

async function applyOp(op: Op): Promise<OpResult> {
  const { table, id } = op;
  const sb = udb();
  const existing = await getRow(table, id);

  if (op.kind === "delete") {
    if (!existing) return { op_id: op.op_id, status: "applied", row: null };
    if (!SYNC_TABLES[table].append && !mayDelete(existing, op.base_updated_at)) {
      return { op_id: op.op_id, status: "conflict", row: existing, reason: "edited on the server" };
    }
    must(await sb.from(table).delete().eq("id", id));
    await afterWrite(table, existing);
    return { op_id: op.op_id, status: "applied", row: null };
  }

  if (op.kind === "update" && !existing) return { op_id: op.op_id, status: "conflict", row: null, reason: "deleted on the server" };
  if (op.kind === "update" && SYNC_TABLES[table].append) return { op_id: op.op_id, status: "rejected", row: null, reason: "Rows in this table are not edited." };

  // Append-only tables: a second check-in for the same habit and day, or the same row id, is the same fact.
  if (SYNC_TABLES[table].append) {
    if (existing) return { op_id: op.op_id, status: "applied", row: existing };
    if (table === "habit_logs") {
      const dup = must<Row | null>(await sb.from("habit_logs").select("*").eq("habit_id", String(op.fields.habit_id)).eq("date", String(op.fields.date)).maybeSingle());
      if (dup) return { op_id: op.op_id, status: "applied", row: dup };
    }
    must(await sb.from(table).insert({ id, ...op.fields }));
    return { op_id: op.op_id, status: "applied", row: await getRow(table, id) };
  }

  if (!existing) {
    // weekly_reviews has one row per week: a phone row for a week the server already has fills that row.
    if (table === "weekly_reviews") {
      const week = must<Row | null>(await sb.from(table).select("*").eq("week_start", String(op.fields.week_start)).maybeSingle());
      if (week) return mergeAndWrite(op, week);
    }
    const values = cleanValues(table, op.fields);
    if (table === "tasks" && !values.title) throw new Error("Title is required.");
    must(await sb.from(table).insert({ id, ...values, ...(table === "tasks" && op.fields.status === "done" ? { status: "done", completed_at: new Date().toISOString() } : {}) }));
    const row = await getRow(table, id);
    if (row) await afterWrite(table, row);
    return { op_id: op.op_id, status: "applied", row };
  }
  return mergeAndWrite(op, existing);
}

async function mergeAndWrite(op: Op, existing: Row): Promise<OpResult> {
  const { table } = op;
  const { apply, dropped } = mergeUpdate({ server: existing, fields: op.fields, baseFields: op.base_fields, baseUpdatedAt: op.base_updated_at });
  const values = cleanValues(table, apply, existing.due_date as string | null | undefined);
  // Same stamp the goal routes use: completed_at follows the status flip (the phone never sends it).
  if (table === "goals" && "status" in apply && apply.status !== existing.status) values.completed_at = apply.status === "completed" ? new Date().toISOString() : null;
  if (Object.keys(values).length) must(await udb().from(table).update(values).eq("id", existing.id));
  if (table === "tasks" && "status" in apply) {
    const done = apply.status === "done";
    if (done !== (existing.status === "done")) await setTaskDoneRow(existing.id, done);
    else if (apply.status !== existing.status) must(await udb().from("tasks").update({ status: apply.status }).eq("id", existing.id));
  }
  const row = await getRow(table, existing.id);
  if (row) await afterWrite(table, row);
  return { op_id: op.op_id, status: dropped.length ? "conflict" : "applied", row, ...(dropped.length ? { dropped } : {}) };
}

/** Same completion rule the other routes use: reaching 100% completes an active goal. */
async function afterWrite(table: SyncTable, row: Row) {
  const goalId = table === "goals" ? row.id : table === "tasks" || table === "goal_milestones" ? (row.goal_id as string | null) : null;
  if (goalId) await completeGoalIfDone(goalId);
}
