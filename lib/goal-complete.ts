import "server-only";
import { must } from "./supabase";
import { udb } from "./tenant";

/**
 * One rule for "a goal is done", used by the phone routes, the shared task code and the web actions:
 * an ACTIVE goal that reaches 100% becomes `completed` and gets `completed_at`.
 *  - number goal: current value >= target (a target of 0 or none never completes)
 *  - milestone goal: every milestone ticked (at least one)
 *  - task goal: every linked task done (at least one)
 * Paused and dropped goals are left alone on purpose: pausing is a choice, so it is not undone.
 * Returns true when the goal was just completed.
 */
export async function completeGoalIfDone(goalId: string): Promise<boolean> {
  const sb = udb();
  const [goal] = must<{ id: string; type: string; status: string; target_value: number | null; current_value: number }[]>(
    await sb.from("goals").select("id,type,status,target_value,current_value").eq("id", goalId).limit(1),
  );
  if (!goal || goal.status !== "active") return false;

  let done = false;
  if (goal.type === "numeric") {
    const target = Number(goal.target_value) || 0;
    done = target > 0 && Number(goal.current_value) >= target;
  } else if (goal.type === "tasks") {
    const rows = must<{ status: string }[]>(await sb.from("tasks").select("status").eq("goal_id", goalId).is("parent_id", null));
    done = rows.length > 0 && rows.every((r) => r.status === "done");
  } else {
    const rows = must<{ done: boolean }[]>(await sb.from("goal_milestones").select("done").eq("goal_id", goalId));
    done = rows.length > 0 && rows.every((r) => r.done);
  }
  if (!done) return false;
  must(await sb.from("goals").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", goalId).eq("status", "active"));
  return true;
}
