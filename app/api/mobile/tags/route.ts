import { NextResponse } from "next/server";
import { mobileGuard } from "@/lib/mobile-api";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Every tag on an open task, with how many open tasks carry it. Most used first. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const rows = must<{ tags: string[] }[]>(await udb().from("tasks").select("tags").neq("status", "done").limit(2000));
  const counts = new Map<string, number>();
  for (const r of rows) for (const tag of r.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const tags = [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return NextResponse.json({ tags });
}
