// Copied from ../../../../lib/goals.ts (pure code, no server imports). Keep both in step; see offline-sync report.
import { diffDays, formatDayMonth, type ISODate } from "./dates";
import type { GoalRow, GoalView } from "./types";

const CURRENCY = new Set(["₹", "$", "€", "£", "¥"]);

function formatAmount(value: number, unit: string | null): string {
  if (unit && CURRENCY.has(unit)) {
    const locale = unit === "₹" ? "en-IN" : "en-US";
    return `${unit}${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)}`;
  }
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function buildGoalView(
  g: GoalRow,
  milestones: { done: number; total: number },
  linkedTasks: { done: number; total: number },
  today: ISODate,
): GoalView {
  let pct = 0;
  let progress = "";

  if (g.type === "numeric") {
    const target = Number(g.target_value) || 0;
    const current = Number(g.current_value) || 0;
    pct = target > 0 ? (current / target) * 100 : 0;
    const isCurrency = !!g.unit && CURRENCY.has(g.unit);
    progress = `${formatAmount(current, g.unit)} of ${formatAmount(target, g.unit)}${!isCurrency && g.unit ? ` ${g.unit}` : ""}`;
  } else if (g.type === "tasks") {
    pct = linkedTasks.total ? (linkedTasks.done / linkedTasks.total) * 100 : 0;
    progress = `${linkedTasks.done} of ${linkedTasks.total} linked tasks`;
  } else {
    pct = milestones.total ? (milestones.done / milestones.total) * 100 : 0;
    progress = `${milestones.done} of ${milestones.total} milestones`;
  }

  const parts = [capitalize(g.category), progress];
  if (g.target_date) {
    const days = diffDays(today, g.target_date);
    parts.push(days < 0 ? `overdue since ${formatDayMonth(g.target_date)}` : `by ${formatDayMonth(g.target_date)}${days > 330 ? ` ${g.target_date.slice(0, 4)}` : ""}`);
  }

  return { id: g.id, title: g.title, pct: Math.max(0, Math.min(100, Math.round(pct))), meta: parts.join(" · ") };
}
