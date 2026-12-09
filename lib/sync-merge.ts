/**
 * Offline sync: the conflict rule, as pure functions (no database, no server-only import) so it can be tested with node.
 * The server is the truth. A phone change to a field is dropped only when the server changed that same field after the
 * phone last synced; every other field of the same change is applied.
 */

export type SyncTable = "tasks" | "habits" | "habit_logs" | "goals" | "goal_milestones" | "goal_updates" | "weekly_reviews";

/** Fields the phone may write, per table. `append` tables never conflict: rows are inserted or removed, never edited. */
export const SYNC_TABLES: Record<SyncTable, { fields: readonly string[]; append: boolean }> = {
  tasks: {
    fields: ["title", "notes", "due_date", "due_time", "priority", "status", "tags", "goal_id", "parent_id", "recurrence", "sort_order", "reminder_offset", "completed_at"],
    append: false,
  },
  habits: { fields: ["name", "short_name", "icon", "color", "days", "target_per_week", "archived", "sort_order"], append: false },
  habit_logs: { fields: ["habit_id", "date"], append: true },
  goals: {
    fields: ["title", "description", "category", "type", "target_value", "current_value", "unit", "timeframe", "target_date", "status", "started_at", "completed_at", "reflection"],
    append: false,
  },
  goal_milestones: { fields: ["goal_id", "title", "done", "sort_order", "done_at"], append: false },
  goal_updates: { fields: ["goal_id", "value", "delta", "note"], append: true },
  weekly_reviews: { fields: ["week_start", "reflection", "summary_json"], append: false },
};

export const isSyncTable = (t: unknown): t is SyncTable => typeof t === "string" && Object.prototype.hasOwnProperty.call(SYNC_TABLES, t);

/** Value equality for column values (arrays and json compare by content). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if (typeof a === "object" && typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  // Postgres returns numeric and time columns as number/"HH:MM:SS"; the phone sends "HH:MM".
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  if (typeof a === "string" && typeof b === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(a) && /^\d{2}:\d{2}(:\d{2})?$/.test(b)) return a.slice(0, 5) === b.slice(0, 5);
  return false;
}

export interface MergeInput {
  /** The row as the server has it now. */
  server: Record<string, unknown> & { updated_at?: string | null };
  /** New values the phone wants (only the fields it changed). */
  fields: Record<string, unknown>;
  /** Values of those same fields when the phone last got them from the server. */
  baseFields?: Record<string, unknown>;
  /** The row's updated_at when the phone last got it. */
  baseUpdatedAt?: string | null;
}
export interface MergeResult {
  /** Fields to write. */
  apply: Record<string, unknown>;
  /** Fields where the server value won; the phone value was dropped. */
  dropped: string[];
}

/**
 * Per-field rule. If the server row is not newer than the phone's base, everything applies.
 * Otherwise a field applies only when the server still holds the value the phone started from
 * (or already holds the new value). A field with no known base counts as changed on the server.
 */
export function mergeUpdate({ server, fields, baseFields, baseUpdatedAt }: MergeInput): MergeResult {
  const apply: Record<string, unknown> = {};
  const dropped: string[] = [];
  const serverNewer = !!server.updated_at && !!baseUpdatedAt && Date.parse(server.updated_at) > Date.parse(baseUpdatedAt);
  const unknownBase = !baseUpdatedAt;
  for (const [f, v] of Object.entries(fields)) {
    if (!serverNewer && !unknownBase) { apply[f] = v; continue; }
    if (sameValue(server[f], v)) continue; // the server already has it
    const hasBase = !!baseFields && Object.prototype.hasOwnProperty.call(baseFields, f);
    if (hasBase && sameValue(server[f], baseFields![f])) apply[f] = v; // server did not touch this field
    else if (!serverNewer && unknownBase) apply[f] = v; // a brand new row from the phone that already exists: phone fills it
    else dropped.push(f);
  }
  return { apply, dropped };
}

/** Delete rule: the phone's delete wins only when the server row has not been edited since the phone's base. */
export function mayDelete(server: { updated_at?: string | null }, baseUpdatedAt?: string | null): boolean {
  if (!server.updated_at || !baseUpdatedAt) return true;
  return Date.parse(server.updated_at) <= Date.parse(baseUpdatedAt);
}

/** Keeps only the fields the phone may write for this table. */
export function pickFields(table: SyncTable, input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) return out;
  for (const f of SYNC_TABLES[table].fields) if (Object.prototype.hasOwnProperty.call(input, f)) out[f] = (input as Record<string, unknown>)[f];
  return out;
}
