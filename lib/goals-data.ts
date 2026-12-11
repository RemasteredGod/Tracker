import "server-only";
import { appTimeZone, diffDays, formatDayMonth, zoned, type ISODate } from "./dates";
import { buildGoalView } from "./goals";
import { must } from "./supabase";
import { udb } from "./tenant";
import { TASK_COLS } from "./tasks";
import type { GoalRow, TaskRow } from "./types";

export interface GoalFull extends GoalRow {
  description: string | null;
  timeframe: "weekly" | "monthly" | "quarterly" | "yearly";
  status: "active" | "paused" | "completed" | "dropped";
  reflection: string | null;
  created_at: string;
  updated_at: string;
}

export interface Milestone {
  id: string;
  goal_id: string;
  title: string;
  done: boolean;
  done_at: string | null;
  sort_order: number;
}

export interface GoalCard {
  id: string;
  title: string;
  category: string;
  timeframe: string;
  status: GoalFull["status"];
  type: GoalFull["type"];
  pct: number;
  progress: string;
  target: string | null;
  daysLeft: number | null;
  statusDate: string;
}

const GOAL_COLS = "id,title,description,category,type,target_value,current_value,unit,timeframe,target_date,status,reflection,created_at,updated_at";

function fmtFull(iso: ISODate) {
  return `${formatDayMonth(iso)} ${iso.slice(0, 4)}`;
}

export function progressText(g: GoalFull, ms: { done: number; total: number }, linked: { done: number; total: number }): string {
  if (g.type === "numeric") {
    const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
    const cur = Number(g.current_value) || 0;
    const tgt = Number(g.target_value) || 0;
    return g.unit && /^[₹$€£¥]$/.test(g.unit) ? `${g.unit}${fmt(cur)} / ${g.unit}${fmt(tgt)}` : `${fmt(cur)} / ${fmt(tgt)}${g.unit ? ` ${g.unit}` : ""}`;
  }
  if (g.type === "tasks") return `${linked.done} of ${linked.total} linked tasks`;
  return `${ms.done} of ${ms.total} milestones`;
}

export async function loadGoalCards(): Promise<GoalCard[]> {
  const sb = udb();
  const [goals, milestones, linked] = await Promise.all([
    sb.from("goals").select(GOAL_COLS).order("target_date", { ascending: true, nullsFirst: false }).then(must<GoalFull[]>),
    sb.from("goal_milestones").select("goal_id,done").then(must<{ goal_id: string; done: boolean }[]>),
    sb.from("tasks").select("goal_id,status").not("goal_id", "is", null).then(must<{ goal_id: string; status: string }[]>),
  ]);
  const today = zoned(new Date(), appTimeZone()).iso;
  return goals.map((g) => {
    const ms = milestones.filter((m) => m.goal_id === g.id);
    const lk = linked.filter((t) => t.goal_id === g.id);
    const msC = { done: ms.filter((m) => m.done).length, total: ms.length };
    const lkC = { done: lk.filter((t) => t.status === "done").length, total: lk.length };
    const view = buildGoalView(g, msC, lkC, today);
    return {
      id: g.id,
      title: g.title,
      category: g.category,
      timeframe: g.timeframe,
      status: g.status,
      type: g.type,
      pct: view.pct,
      progress: progressText(g, msC, lkC),
      target: g.target_date ? fmtFull(g.target_date) : null,
      daysLeft: g.target_date ? diffDays(today, g.target_date) : null,
      statusDate: formatDayMonth(g.updated_at.slice(0, 10)),
    };
  });
}

export async function loadGoal(id: string) {
  const sb = udb();
  const [goal] = must<GoalFull[]>(await sb.from("goals").select(GOAL_COLS).eq("id", id).limit(1));
  if (!goal) return null;
  const [milestones, linked, unlinked] = await Promise.all([
    sb.from("goal_milestones").select("id,goal_id,title,done,done_at,sort_order").eq("goal_id", id).order("sort_order").then(must<Milestone[]>),
    sb.from("tasks").select(TASK_COLS).eq("goal_id", id).is("parent_id", null).then(must<TaskRow[]>),
    sb.from("tasks").select("id,title,due_date").is("goal_id", null).is("parent_id", null).neq("status", "done").order("due_date", { ascending: true, nullsFirst: false }).limit(200)
      .then(must<{ id: string; title: string; due_date: string | null }[]>),
  ]);

  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;
  const msC = { done: milestones.filter((m) => m.done).length, total: milestones.length };
  const lkC = { done: linked.filter((t) => t.status === "done").length, total: linked.length };
  const view = buildGoalView(goal, msC, lkC, today);

  // Pace: where you'd be with steady progress from creation to target date.
  const created = zoned(new Date(goal.created_at), tz).iso;
  let expected: number | null = null;
  if (goal.target_date && goal.target_date > created) {
    const total = diffDays(created, goal.target_date);
    expected = Math.max(0, Math.min(100, Math.round((diffDays(created, today) / total) * 100)));
  }

  // Progress history from completion timestamps (not available for numeric goals).
  let history: { date: ISODate; pct: number }[] = [];
  const stamps =
    goal.type === "milestone"
      ? milestones.filter((m) => m.done && m.done_at).map((m) => m.done_at!)
      : goal.type === "tasks"
        ? linked.filter((t) => t.status === "done" && t.completed_at).map((t) => t.completed_at!)
        : [];
  const total = goal.type === "milestone" ? msC.total : lkC.total;
  if (total && goal.type !== "numeric") {
    const days = stamps.map((s) => zoned(new Date(s), tz).iso).sort();
    history = [{ date: created, pct: 0 }];
    days.forEach((d, i) => history.push({ date: d < created ? created : d, pct: Math.round(((i + 1) / total) * 100) }));
    history.push({ date: today, pct: view.pct });
  }

  return {
    goal,
    milestones,
    linked: linked.sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || (a.due_date ?? "9").localeCompare(b.due_date ?? "9")),
    unlinked,
    pct: view.pct,
    progress: progressText(goal, msC, lkC),
    expected,
    history,
    created,
    today,
    targetLabel: goal.target_date ? fmtFull(goal.target_date) : null,
    daysLeft: goal.target_date ? diffDays(today, goal.target_date) : null,
    createdLabel: fmtFull(created),
  };
}

