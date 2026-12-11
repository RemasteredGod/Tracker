import { NextResponse } from "next/server";
import { appTimeZone, DEFAULT_FMT, zoned, zonedMidnight } from "@/lib/dates";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { describeRule } from "@/lib/recurrence";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { TASK_COLS } from "@/lib/tasks";
import { createTaskRow, isDate, isTime, quickAddRow, PRIORITIES } from "@/lib/task-ops";
import type { TaskRow } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Top-level tasks, capped at 300. Query:
 *  status = open (default) | done | all
 *  view   = today | overdue | upcoming | done_today (done_today = done since local midnight)
 *  from, to = YYYY-MM-DD inclusive due-date range
 *  tag    = only tasks carrying this tag
 */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const p = new URL(req.url).searchParams;
  const view = p.get("view");
  const status = view === "done_today" ? "done" : (p.get("status") ?? "open");
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;
  let q = udb().from("tasks").select(TASK_COLS).is("parent_id", null);
  if (status === "open") q = q.neq("status", "done");
  else if (status === "done") q = q.eq("status", "done");
  if (view === "today") q = q.eq("due_date", today);
  else if (view === "overdue") q = q.neq("status", "done").lt("due_date", today);
  else if (view === "upcoming") q = q.gt("due_date", today);
  else if (view === "done_today") q = q.gte("completed_at", zonedMidnight(today, tz).toISOString());
  const from = p.get("from"), to = p.get("to"), tag = p.get("tag");
  if (view && !["today", "overdue", "upcoming", "done_today"].includes(view)) return bad("Unknown view.");
  if (tag && /[,{}"\\]/.test(tag)) return bad("Bad tag.");
  if (from && to && from > to) return bad("from must not be after to.");
  if (from) { if (!isDate(from)) return bad("Bad from date."); q = q.gte("due_date", from); }
  if (to) { if (!isDate(to)) return bad("Bad to date."); q = q.lte("due_date", to); }
  if (tag) q = q.contains("tags", [tag.slice(0, 40)]);
  q = status === "done"
    ? q.order("completed_at", { ascending: false, nullsFirst: false })
    : q.order("due_date", { ascending: true, nullsFirst: false }).order("due_time", { ascending: true, nullsFirst: false });
  const rows = must<TaskRow[]>(await q.limit(300));

  // Extras the Tasks screen shows: goal name, subtask progress, repeat label.
  const sb = udb();
  const goalIds = [...new Set(rows.map((r) => r.goal_id).filter((g): g is string => !!g))];
  const [goals, subs] = await Promise.all([
    goalIds.length ? sb.from("goals").select("id,title").in("id", goalIds).then(must<{ id: string; title: string }[]>) : Promise.resolve([]),
    // Ids go in the URL, so ask in chunks of 100 to stay under gateway URL limits.
    Promise.all(Array.from({ length: Math.ceil(rows.length / 100) }, (_, i) =>
      sb.from("tasks").select("parent_id,status").in("parent_id", rows.slice(i * 100, i * 100 + 100).map((r) => r.id)).then(must<{ parent_id: string; status: string }[]>),
    )).then((parts) => parts.flat()),
  ]);
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));
  const subCount = new Map<string, { done: number; total: number }>();
  for (const s of subs) {
    const c = subCount.get(s.parent_id) ?? { done: 0, total: 0 };
    c.total++;
    if (s.status === "done") c.done++;
    subCount.set(s.parent_id, c);
  }
  const tasks = rows.map((r) => ({
    ...r,
    goal_title: r.goal_id ? goalTitle.get(r.goal_id) ?? null : null,
    subtasks: subCount.get(r.id) ?? null,
    repeat: r.recurrence ? describeRule(r.recurrence, r.due_date) : null,
  }));
  // `today` is the server day (APP_TIMEZONE) the views above used, so the phone can label days the same way.
  return NextResponse.json({ tasks, today });
}

/**
 * Create a task. Either { text } (natural language: "call mom tomorrow 5pm")
 * or { title, due_date?, due_time?, priority? }.
 */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const body = await readJson(req);
  if (!body) return bad();

  if (typeof body.text === "string") {
    const text = body.text.trim().slice(0, 300);
    if (!text) return bad("Text is required.");
    const res = await quickAddRow(text, DEFAULT_FMT.order, DEFAULT_FMT);
    if (!res.ok) return bad(res.error);
    return NextResponse.json({ id: res.id, title: res.title, when: res.when }, { status: 201 });
  }

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  if (!title) return bad("Title is required.");
  const priority = PRIORITIES.find((p) => p === body.priority);
  const id = await createTaskRow({
    title,
    ...(isDate(body.due_date) ? { due_date: body.due_date } : {}),
    ...(isTime(body.due_time) ? { due_time: body.due_time } : {}),
    ...(priority ? { priority } : {}),
  });
  return NextResponse.json({ id }, { status: 201 });
}
