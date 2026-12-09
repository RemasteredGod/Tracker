import NetInfo from "@react-native-community/netinfo";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { ApiError, AuthError, call, getSession, OfflineError, send, SERVER_SLOW } from "../net";
import { getDb, getMeta, getRow, listRows, onWipe, putRow, removeRow, setMeta, TABLES, type Row, type Table } from "./db";
import { bumpData, opsForRow, overlay, pendingCount, pendingOps, setChangeHandler, type OutboxOp } from "./store";

/**
 * Sync engine. One endpoint, two calls:
 *   POST /api/mobile/sync  {ops}    sends the outbox; each answer carries the server's row, which replaces ours.
 *   GET  /api/mobile/sync?since=    every row changed since the last cursor (first call: everything).
 * Runs on launch, when the network returns, when the app comes to the front, 2 s after a local change, and on pull-to-refresh.
 * There is no polling timer. When the server fails, it retries after 2, 5, 15, then 60 seconds.
 */

export interface ConflictItem { id: number; tbl: string; row_id: string; label: string; detail: string; at: string }
export interface SyncStatus {
  /** False when the last request never reached the server, or the OS says there is no network. */
  online: boolean;
  syncing: boolean;
  /** Changes still waiting in the outbox. */
  pending: number;
  /** Last problem message from the server (not offline). */
  error: string | null;
  lastSyncAt: number | null;
  /** True when the server has no sync route yet and the data came from a one-time snapshot of the old routes. Writes wait in the outbox. */
  limited: boolean;
  /** Last 20 changes where the server value replaced the phone's. */
  conflicts: ConflictItem[];
}

let status: SyncStatus = { online: true, syncing: false, pending: 0, error: null, lastSyncAt: null, limited: false, conflicts: [] };
const subs = new Set<() => void>();
const setStatus = (p: Partial<SyncStatus>) => { status = { ...status, ...p }; subs.forEach((f) => f()); };
export const useSyncStatus = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => status, () => status);

export const BACKOFF_MS = [2000, 5000, 15000, 60000];
const DEBOUNCE_MS = 2000;
const PULL_EVERY_MS = 60_000;
const MAX_CONFLICTS = 20;

let running = false;
let again: { pull: boolean } | null = null;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastPullAt = 0;
let started = false;
let authLost: () => void = () => {};
/** The app registers its sign-out here, so an expired session (401 during sync) returns to the sign-in screen. */
export const onAuthLost = (f: () => void) => { authLost = f; };

const clearTimer = () => { if (timer) clearTimeout(timer); timer = null; };
const later = (ms: number, pull: boolean) => { clearTimer(); timer = setTimeout(() => { timer = null; void syncNow({ pull }); }, ms); };

async function refreshCounts() {
  const [pending, conflicts, limited] = await Promise.all([pendingCount(), (await getDb()).getAllAsync<ConflictItem>("SELECT * FROM conflicts ORDER BY id DESC LIMIT ?", [MAX_CONFLICTS]), getMeta("limited")]);
  setStatus({ pending, conflicts, limited: limited === "1" });
}

async function addConflict(tbl: string, row_id: string, label: string, detail: string) {
  const db = await getDb();
  await db.runAsync("INSERT INTO conflicts (tbl, row_id, label, detail, at) VALUES (?,?,?,?,?)", [tbl, row_id, label, detail, new Date().toISOString()]);
  await db.runAsync("DELETE FROM conflicts WHERE id NOT IN (SELECT id FROM conflicts ORDER BY id DESC LIMIT ?)", [MAX_CONFLICTS]);
}
export async function clearConflicts() { await (await getDb()).runAsync("DELETE FROM conflicts"); await refreshCounts(); }

const labelOf = (r: Row | null, fallback: string) => String(r?.title ?? r?.name ?? r?.week_start ?? fallback).slice(0, 80);
const FIELD_NAMES: Record<string, string> = { due_date: "due date", due_time: "time", short_name: "short name", target_per_week: "weekly target", current_value: "value", target_value: "target", target_date: "target date" };
const nice = (f: string) => FIELD_NAMES[f] ?? f.replace(/_/g, " ");

/** Server rows come with "HH:MM:SS" times; the app works with "HH:MM". */
const tidy = (t: Table, r: Row): Row => (t === "tasks" && typeof r.due_time === "string" ? { ...r, due_time: r.due_time.slice(0, 5) } : r);

async function applyServerRow(t: Table, row: Row) {
  await putRow(t, await overlay(t, tidy(t, row)));
}

/** A 2xx answer that is not a sync payload (an HTML page, "{}", wrong shape). It must never count as a successful sync. */
class BadReply extends Error { constructor() { super("Server is not updated yet"); } }

/** The plain-words reason shown in the banner and Settings. */
function reasonOf(e: unknown): string {
  if (e instanceof AuthError) return "Signed out";
  if (e instanceof BadReply) return e.message;
  if (e instanceof ApiError) {
    if (e.status === 404 || e.status === 503) return "Server is not updated yet";
    if (e.status === 0 || (e.status ?? 0) >= 500 || e.message === SERVER_SLOW) return "Server did not answer";
    return e.message;
  }
  return "Sync failed";
}
/** The server has no sync route (404, or a 200 that is not a sync payload). */
const routeMissing = (e: unknown) => e instanceof BadReply || (e instanceof ApiError && e.status === 404);

interface PushResult { op_id: string; status: "applied" | "conflict" | "rejected"; row: Row | null; dropped?: string[]; reason?: string }

async function push(): Promise<void> {
  const db = await getDb();
  const ops = await pendingOps(100);
  if (!ops.length) return;
  const ids = ops.map((o) => o.seq);
  await db.runAsync(`UPDATE outbox SET inflight = 1 WHERE seq IN (${ids.map(() => "?").join(",")})`, ids);
  let results: PushResult[];
  try {
    const body = ops.map((o) => ({ op_id: o.op_id, table: o.tbl, id: o.row_id, kind: o.kind, base_updated_at: o.base_updated_at, base_fields: o.base_fields, fields: o.fields }));
    const reply = await call<{ results?: PushResult[] }>("/sync", send("POST", { ops: body }));
    if (!Array.isArray(reply?.results)) throw new BadReply(); // HTML, "{}" or any other 200 that is not a sync answer
    results = reply.results;
  } catch (e) {
    await db.runAsync(`UPDATE outbox SET inflight = 0 WHERE seq IN (${ids.map(() => "?").join(",")})`, ids);
    throw e;
  }
  const byOp = new Map(results.map((r) => [r.op_id, r]));
  for (const op of ops) {
    const r = byOp.get(op.op_id);
    if (!r) { await db.runAsync("UPDATE outbox SET inflight = 0 WHERE seq = ?", [op.seq]); continue; } // no answer: send again
    await db.runAsync("DELETE FROM outbox WHERE seq = ?", [op.seq]);
    await settle(op, r);
  }
}

/** The server decided: its row replaces ours. Conflicts are written to the list the banner shows. */
async function settle(op: OutboxOp, r: PushResult) {
  const t = op.tbl;
  const before = await getRow(t, op.row_id);
  const name = labelOf(before ?? r.row, "an item");
  if (r.status === "rejected") {
    // Could not be saved. A new row that was refused is removed; an edit is reset by the next pull.
    if (op.kind === "insert") await removeRow(t, op.row_id);
    await addConflict(t, op.row_id, name, `Could not save${r.reason ? `: ${r.reason}` : ""}`);
    return;
  }
  if (r.row) await applyServerRow(t, r.row);
  else if (op.kind !== "insert") await removeRow(t, op.row_id); // deleted (by us, or on the server)
  if (r.status === "conflict") {
    if (!r.row) await addConflict(t, op.row_id, name, "Deleted on the server, so your change was dropped");
    else if (op.kind === "delete") await addConflict(t, op.row_id, name, "Changed on the server, so it was kept");
    else await addConflict(t, op.row_id, name, `Server value kept for ${(r.dropped ?? []).map(nice).join(", ") || "some fields"}`);
  }
}

interface PullResponse { cursor: string; full: boolean; tables: Partial<Record<Table, Row[]>>; deleted: { table: Table; id: string }[] }

async function pull(): Promise<void> {
  const since = await getMeta("cursor");
  const res = await call<PullResponse>(`/sync${since ? `?since=${encodeURIComponent(since)}` : ""}`);
  // Only a real sync payload may touch the store or the cursor.
  if (!res || typeof res.cursor !== "string" || !res.tables || typeof res.tables !== "object" || (res.full && !TABLES.every((t) => Array.isArray(res.tables[t])))) throw new BadReply();
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of TABLES) {
      const rows = res.tables?.[t] ?? [];
      for (const r of rows) {
        if (!r || typeof r.id !== "string") continue;
        const pendingDelete = (await opsForRow(t, r.id)).some((o) => o.kind === "delete");
        if (!pendingDelete) await applyServerRow(t, r);
      }
      if (res.full) {
        // A full snapshot is the truth: rows the server no longer has go, unless they are new on this phone and unsent.
        const keep = new Set(rows.map((r) => r.id));
        for (const local of await listRows(t)) {
          if (keep.has(local.id)) continue;
          if ((await opsForRow(t, local.id)).some((o) => o.kind === "insert")) continue;
          await removeRow(t, local.id);
        }
      }
    }
    for (const d of res.deleted ?? []) {
      if (!TABLES.includes(d.table)) continue;
      if ((await opsForRow(d.table, d.id)).some((o) => o.kind === "insert")) continue;
      await removeRow(d.table, d.id);
    }
    await setMeta("cursor", res.cursor);
    await setMeta("limited", null); // the real route answered: the snapshot is replaced by the real data
  });
  lastPullAt = Date.now();
}

/**
 * First-run fallback, only for a phone that has never synced while the server has no /sync route.
 * Copies a one-time snapshot from the old routes into the store. No cursor is saved, so the real route is tried again later.
 */
async function snapshotFromOldRoutes(): Promise<void> {
  const [tasks, goals, habits] = await Promise.all([
    call<{ tasks?: Row[] }>("/tasks?status=all"), call<{ goals?: Row[] }>("/goals"), call<{ habits?: Row[] }>("/habits"),
  ]);
  if (!Array.isArray(tasks?.tasks) || !Array.isArray(goals?.goals) || !Array.isArray(habits?.habits)) throw new BadReply();
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const [t, rows] of [["tasks", tasks.tasks], ["goals", goals.goals], ["habits", habits.habits]] as [Table, Row[]][]) {
      for (const r of rows) {
        if (!r || typeof r.id !== "string") continue;
        if ((await opsForRow(t, r.id)).some((o) => o.kind === "delete")) continue;
        await applyServerRow(t, r);
      }
    }
    await setMeta("limited", "1");
  });
}

/** Push the outbox, then (when asked, or when the last pull is old) pull. Safe to call at any time. */
export async function syncNow(opts: { pull?: boolean } = {}): Promise<void> {
  if (!(await getSession().catch(() => null))) return;
  if (running) { again = { pull: !!opts.pull || !!again?.pull }; return; }
  running = true;
  clearTimer();
  setStatus({ syncing: true });
  try {
    await push();
    if (opts.pull || Date.now() - lastPullAt > PULL_EVERY_MS) await pull();
    failures = 0;
    await refreshCounts().catch(() => {});
    setStatus({ online: true, error: null, lastSyncAt: Date.now() });
    bumpData();
  } catch (e) {
    if (routeMissing(e) && !(await getMeta("cursor")) && !(await getMeta("limited"))) {
      try { await snapshotFromOldRoutes(); bumpData(); } catch { /* the banner shows the first reason below */ }
    }
    if (e instanceof AuthError) { setStatus({ error: "Signed out" }); authLost(); } // the token is gone: the app goes back to the sign-in screen
    else if (e instanceof OfflineError) setStatus({ online: false }); // the network listener calls us when it is back
    else {
      setStatus({ online: true, error: reasonOf(e) });
      // A 4xx will not get better by itself (for example the server has no sync migration yet): wait the longest time.
      const wait = routeMissing(e) || (e instanceof ApiError && e.status && e.status < 500 && e.status !== 503) ? BACKOFF_MS.at(-1)! : BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)];
      failures++;
      later(wait, !!opts.pull);
    }
  } finally {
    running = false;
    await refreshCounts().catch(() => {});
    setStatus({ syncing: false });
    // After a failure the backoff timer is already set: do not skip the wait because the user kept editing.
    if (again && !timer) { const a = again; again = null; void syncNow(a); } else again = null;
  }
}

/** Called after every local edit. */
const scheduleSoon = () => {
  void refreshCounts().catch(() => {});
  if (running) { again = again ?? { pull: false }; return; } // an edit made while a sync runs is sent right after it
  if (status.online) later(DEBOUNCE_MS, false);
};

/** Starts the listeners. Call once after sign-in; returns a stop function. */
export function startSync(): () => void {
  if (started) return () => {};
  started = true;
  setChangeHandler(scheduleSoon);
  const off = onWipe(() => { clearTimer(); failures = 0; lastPullAt = 0; setStatus({ pending: 0, conflicts: [], error: null, lastSyncAt: null, limited: false }); });
  let wasUp = true;
  const net = NetInfo.addEventListener((s) => {
    const up = s.isConnected !== false;
    setStatus({ online: up });
    if (up && !wasUp) { failures = 0; void syncNow({ pull: true }); }
    wasUp = up;
  });
  const app = AppState.addEventListener("change", (s) => { if (s === "active") void syncNow({ pull: true }); });
  void refreshCounts().catch(() => {});
  void syncNow({ pull: true });
  return () => { started = false; net(); app.remove(); off(); clearTimer(); setChangeHandler(() => {}); };
}
