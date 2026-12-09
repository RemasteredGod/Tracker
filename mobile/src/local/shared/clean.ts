// Copied from lib/mobile-api-clean.ts
/** Input validation for the mobile habit and goal routes. Returns the cleaned row, or an error string. */

export function cleanHabit(b: Record<string, unknown>): Record<string, unknown> | string {
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  if (!name) return "Name can't be empty.";
  const t = typeof b.target_per_week === "number" && b.target_per_week > 0 ? Math.min(7, Math.round(b.target_per_week)) : null;
  const raw = Array.isArray(b.days) ? b.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  const days = t ? null : [...new Set(raw)].sort();
  return {
    name,
    short_name: typeof b.short_name === "string" ? b.short_name.trim().slice(0, 20) || null : null,
    target_per_week: t,
    days: days && days.length && days.length < 7 ? days : null,
  };
}

const TYPES = ["milestone", "numeric", "tasks"];
const TIMEFRAMES = ["weekly", "monthly", "quarterly", "yearly"];
const STATUSES = ["active", "paused", "completed", "dropped"];

/** Only keys present in the body are returned. */
export function cleanGoal(b: Record<string, unknown>, requireTitle: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  if (b.title !== undefined || requireTitle) {
    const t = typeof b.title === "string" ? b.title.trim().slice(0, 200) : "";
    if (!t) return "Title can't be empty.";
    out.title = t;
  }
  if (typeof b.category === "string") out.category = b.category.trim().toLowerCase().slice(0, 40) || "personal";
  if (typeof b.type === "string" && TYPES.includes(b.type)) out.type = b.type;
  if (typeof b.timeframe === "string" && TIMEFRAMES.includes(b.timeframe)) out.timeframe = b.timeframe;
  if (typeof b.status === "string" && STATUSES.includes(b.status)) out.status = b.status;
  if (b.target_date === null || (typeof b.target_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.target_date))) out.target_date = b.target_date;
  if (b.target_value === null || (typeof b.target_value === "number" && Number.isFinite(b.target_value))) out.target_value = b.target_value;
  // Zero or more, and not absurd: the update sheet cannot go below 0 either.
  if (typeof b.current_value === "number" && Number.isFinite(b.current_value) && b.current_value >= 0 && b.current_value <= 1e12) out.current_value = b.current_value;
  if (b.unit === null || typeof b.unit === "string") out.unit = typeof b.unit === "string" ? b.unit.trim().slice(0, 20) || null : null;
  if (b.reflection === null || typeof b.reflection === "string") out.reflection = typeof b.reflection === "string" ? b.reflection.trim().slice(0, 2000) || null : null;
  if (b.started_at === null || (typeof b.started_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.started_at))) out.started_at = b.started_at;
  return out;
}
