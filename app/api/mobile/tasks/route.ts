import { NextResponse } from "next/server";
import { DEFAULT_FMT } from "@/lib/dates";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { db, must } from "@/lib/supabase";
import { TASK_COLS } from "@/lib/tasks";
import { createTaskRow, isDate, isTime, quickAddRow, PRIORITIES } from "@/lib/task-ops";
import type { TaskRow } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Top-level tasks. ?status=open (default) | done | all. Capped at 300. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const status = new URL(req.url).searchParams.get("status") ?? "open";
  let q = db().from("tasks").select(TASK_COLS).is("parent_id", null);
  if (status === "open") q = q.neq("status", "done");
  else if (status === "done") q = q.eq("status", "done");
  q = status === "done"
    ? q.order("completed_at", { ascending: false, nullsFirst: false })
    : q.order("due_date", { ascending: true, nullsFirst: false });
  const rows = must<TaskRow[]>(await q.limit(300));
  return NextResponse.json({ tasks: rows });
}

/**
 * Create a task. Either { text } (natural language: "call mom tomorrow 5pm")
 * or { title, due_date?, due_time?, priority? }.
 */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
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
