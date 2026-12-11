import { enterAs, ownerCtx } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import {
  deleteTaskRow, isDate, isTime, PRIORITIES, setTaskDoneRow, updateTaskRow, UUID, type TaskPatch,
} from "@/lib/task-ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Mark done / not done. Body: { done: boolean } */
export async function POST(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const body = await readJson(req);
  if (!body || typeof body.done !== "boolean") return bad("done must be true or false.");
  const res = await setTaskDoneRow(id, body.done);
  return NextResponse.json({ ok: true, spawnedDue: res.spawnedDue });
}

/** Edit. Body: any of title, notes, due_date, due_time (null clears), priority. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const b = await readJson(req);
  if (!b) return bad();

  const patch: TaskPatch = {};
  if (typeof b.title === "string") {
    const t = b.title.trim().slice(0, 300);
    if (!t) return bad("Title can't be empty.");
    patch.title = t;
  }
  if (b.notes === null || typeof b.notes === "string") patch.notes = b.notes === null ? null : b.notes.slice(0, 5000);
  if (b.due_date === null || isDate(b.due_date)) patch.due_date = b.due_date as string | null;
  if (b.due_time === null || isTime(b.due_time)) patch.due_time = b.due_time as string | null;
  const p = PRIORITIES.find((x) => x === b.priority);
  if (p) patch.priority = p;
  if (!Object.keys(patch).length) return bad("Nothing to update.");

  await updateTaskRow(id, patch);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  await deleteTaskRow(id);
  return NextResponse.json({ ok: true });
}
