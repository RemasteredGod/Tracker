import "server-only";
import { McpServer, type ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import { revalidatePath } from "next/cache";
import { queueCalendarPush } from "./calendar-push";
import { z, type ZodRawShape } from "zod";
import { addDays, appTimeZone, DEFAULT_FMT, formatLongDate, weekdayIndex, WEEKDAYS_SHORT } from "./dates";
import { buildGoalView } from "./goals";
import { buildHabitView, HABIT_HISTORY_DAYS, isScheduled } from "./habits";
import type { Caller } from "./oauth";
import { MORNING_PROMPT } from "./morning-prompt";
import { must } from "./supabase";
import { udb } from "./tenant";
import {
  appToday, createTaskRow, deleteTaskRow, moveOverdueRows, PRIORITIES, quickAddRow, setTaskDoneRow, updateTaskRow, UUID,
} from "./task-ops";
import type { GoalRow, HabitRow } from "./types";

/*
 * The tracker's MCP server: tools that Claude, ChatGPT and other AI apps call
 * over /api/mcp. Every change is written to agent_activity with the app's name.
 *
 * Prompt-injection boundary. Whatever a tool returns lands in the model's
 * context, so these tools read only the owner's own records: tasks, habits,
 * habit_logs, goals, goal_milestones, journal_entries, metrics, metric_logs
 * and agent_activity. They must never read `bookings` (visitor names and
 * notes) or Google Calendar event titles — that is third-party text. The one
 * outside string that does come back is agent_activity.client_name, which an
 * app chose for itself; registration strips control characters and caps it at
 * 80 characters so it stays a label.
 */

/**
 * Every tool in one table: its access level and its annotations. Clients read
 * `destructiveHint` as **true** unless told otherwise, so each one is spelled
 * out rather than left to the default. Keeping it here means the read/write
 * split and the hints can't drift apart, and a narrower caller (F-003's
 * read-only agent keys) is one filter rather than a second list.
 */
export const TOOL_META = {
  get_day_overview: { access: "read", annotations: { readOnlyHint: true } },
  list_tasks: { access: "read", annotations: { readOnlyHint: true } },
  list_habits: { access: "read", annotations: { readOnlyHint: true } },
  list_goals: { access: "read", annotations: { readOnlyHint: true } },
  get_journal: { access: "read", annotations: { readOnlyHint: true } },
  get_recent_ai_activity: { access: "read", annotations: { readOnlyHint: true } },
  add_task: { access: "write", annotations: { destructiveHint: false, idempotentHint: false } },
  update_task: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  complete_task: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  set_habit: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  update_goal_progress: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  set_milestone: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  save_journal: { access: "write", annotations: { destructiveHint: false, idempotentHint: true } },
  // Overwrites due dates with no undo in the app, so it is genuinely destructive.
  move_overdue_to_today: { access: "write", annotations: { destructiveHint: true, idempotentHint: true } },
  delete_task: { access: "write", annotations: { destructiveHint: true, idempotentHint: true } },
} as const satisfies Record<string, { access: "read" | "write"; annotations: Record<string, boolean> }>;

export type ToolName = keyof typeof TOOL_META;

/** True when a caller's scopes allow this tool. F-003 issues ["tracker:read"]. */
export function toolAllowed(name: ToolName, scopes: string[]): boolean {
  const write = scopes.includes("tracker");
  return TOOL_META[name].access === "read" ? write || scopes.includes("tracker:read") : write;
}

const TASK_FIELDS = "id,title,notes,due_date,due_time,priority,status,tags,recurrence,goal_id,completed_at";

interface TaskOut {
  id: string; title: string; notes: string | null; due_date: string | null; due_time: string | null;
  priority: string; status: string; tags: string[]; recurrence: string | null; goal_id: string | null; completed_at: string | null;
}

const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const timeArg = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)");
const idArg = z.string().regex(UUID, "Must be an id returned by another tool");

function text(value: unknown) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

/** Wraps a tool body: turns thrown errors into tool errors instead of protocol errors. */
async function run<T>(fn: () => Promise<T>) {
  try {
    return text(await fn());
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Something went wrong.");
  }
}

const shortTask = (t: TaskOut) => ({
  id: t.id,
  title: t.title,
  due: [t.due_date, t.due_time].filter(Boolean).join(" ") || null,
  priority: t.priority,
  status: t.status,
  ...(t.tags?.length ? { tags: t.tags } : {}),
  ...(t.recurrence ? { repeats: t.recurrence } : {}),
  ...(t.notes ? { notes: t.notes.length > 300 ? `${t.notes.slice(0, 300)}…` : t.notes } : {}),
});

async function taskTitle(id: string): Promise<string> {
  const { data } = await udb().from("tasks").select("title").eq("id", id).maybeSingle();
  if (!data) throw new Error("No task with that id.");
  return (data as { title: string }).title;
}

async function habitsFor(date: string) {
  const sb = udb();
  const [habits, logs] = await Promise.all([
    sb.from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).order("sort_order").order("created_at").then(must<HabitRow[]>),
    sb.from("habit_logs").select("habit_id,date").gte("date", addDays(date, -HABIT_HISTORY_DAYS)).lte("date", date).limit(50_000).then(must<{ habit_id: string; date: string }[]>),
  ]);
  const byHabit = new Map<string, Set<string>>();
  for (const l of logs) {
    let s = byHabit.get(l.habit_id);
    if (!s) byHabit.set(l.habit_id, (s = new Set()));
    s.add(l.date);
  }
  return habits.map((h) => {
    const v = buildHabitView(h, byHabit.get(h.id) ?? new Set(), date);
    return {
      id: h.id,
      name: h.name,
      due_on_date: isScheduled(h, date),
      done_on_date: byHabit.get(h.id)?.has(date) ?? false,
      ...(v.frequencyLabel ? { frequency: v.frequencyLabel } : {}),
      streak: v.streakLabel,
    };
  });
}

async function moodMetricId(create: boolean): Promise<string | null> {
  const { data } = await udb().from("metrics").select("id").ilike("name", "mood").eq("archived", false).limit(1).maybeSingle();
  if (data) return (data as { id: string }).id;
  if (!create) return null;
  return must<{ id: string }>(await udb().from("metrics").insert({ name: "Mood", unit: "1–5" }).select("id").single()).id;
}

async function journalFor(date: string) {
  const [entry, moodId] = await Promise.all([
    udb().from("journal_entries").select("went_well,improve,notes").eq("date", date).maybeSingle(),
    moodMetricId(false),
  ]);
  let mood: number | null = null;
  if (moodId) {
    const { data } = await udb().from("metric_logs").select("value").eq("metric_id", moodId).eq("date", date).maybeSingle();
    mood = data ? Number((data as { value: number }).value) : null;
  }
  return entry.data || mood !== null ? { ...(entry.data ?? {}), mood } : null;
}

export function buildMcpServer(caller: Caller): McpServer {
  const server = new McpServer(
    { name: "yearlong", title: "Yearlong", version: "1.0.0" },
    {
      instructions:
        "Yearlong: personal task, habit, goal and journal tracker. Every tool reads and changes only the signed-in person's own data. Dates are YYYY-MM-DD in the user's timezone " +
        `(${appTimeZone()}); times are HH:MM 24-hour. Use get_day_overview first for anything about today. ` +
        "Task ids come from get_day_overview or list_tasks. Confirm with the user before deleting tasks or making bulk changes.",
    },
  );

  const log = async (toolName: string, summary: string) => {
    await udb().from("agent_activity").insert({
      client_id: caller.id,
      client_name: caller.name,
      tool: toolName,
      summary: summary.slice(0, 500),
    });
    revalidatePath("/", "layout");
    queueCalendarPush();
  };

  /**
   * Registers one tool from TOOL_META: it supplies the annotations and
   * decides whether this caller sees the tool at all, so a read-only caller
   * gets a tools/list without the write tools. The same table also guards the
   * call itself, so access never depends on what was listed.
   */
  function tool<A extends ZodRawShape>(
    name: ToolName,
    config: { title: string; description: string; inputSchema: A },
    handler: ToolCallback<A>,
  ): void {
    if (!toolAllowed(name, caller.scopes)) return;
    const guarded = ((...a: Parameters<ToolCallback<A>>) => {
      if (!toolAllowed(name, caller.scopes)) return fail("This connection isn't allowed to make changes.");
      return (handler as (...args: unknown[]) => unknown)(...a);
    }) as ToolCallback<A>;
    server.registerTool(name, { ...config, annotations: TOOL_META[name].annotations }, guarded);
  }

  // ── Read ───────────────────────────────────────────────────────────
  tool(
    "get_day_overview",
    {
      title: "Get day overview",
      description:
        "Everything about one day (default today): overdue tasks, yesterday's unfinished tasks, the day's tasks with done/pending counts, " +
        "tomorrow's tasks, habits due and done, and the previous day's journal. Start here for daily planning or check-ins.",
      inputSchema: { date: dateArg.optional().describe("Day to show, YYYY-MM-DD. Defaults to today.") },
    },
    ({ date }) =>
      run(async () => {
        const today = appToday();
        const day = date ?? today;
        const yesterday = addDays(day, -1);
        const sb = udb();
        const [dayTasks, overdue, tomorrow, habits, journal] = await Promise.all([
          sb.from("tasks").select(TASK_FIELDS).is("parent_id", null).eq("due_date", day).order("due_time", { nullsFirst: false }).then(must<TaskOut[]>),
          sb.from("tasks").select(TASK_FIELDS).is("parent_id", null).neq("status", "done").lt("due_date", day).order("due_date").limit(100).then(must<TaskOut[]>),
          sb.from("tasks").select(TASK_FIELDS).is("parent_id", null).neq("status", "done").eq("due_date", addDays(day, 1)).then(must<TaskOut[]>),
          habitsFor(day),
          journalFor(yesterday),
        ]);
        const done = dayTasks.filter((t) => t.status === "done").length;
        return {
          date: day,
          weekday: WEEKDAYS_SHORT[weekdayIndex(day)],
          label: formatLongDate(day, DEFAULT_FMT),
          is_today: day === today,
          counts: { tasks: dayTasks.length, done, pending: dayTasks.length - done, overdue: overdue.length },
          yesterday_unfinished: overdue.filter((t) => t.due_date === yesterday).map(shortTask),
          older_overdue: overdue.filter((t) => t.due_date !== yesterday).map(shortTask),
          tasks: dayTasks.map(shortTask),
          tomorrow: tomorrow.map(shortTask),
          habits: habits.filter((h) => h.due_on_date || h.done_on_date),
          previous_day_journal: journal,
        };
      }),
  );

  tool(
    "list_tasks",
    {
      title: "List tasks",
      description:
        "Find tasks. With no filters: open tasks that are overdue or due in the next 7 days. Filter by date range, status, tag or text.",
      inputSchema: {
        from: dateArg.optional().describe("Earliest due date (inclusive)."),
        to: dateArg.optional().describe("Latest due date (inclusive)."),
        status: z.enum(["open", "done", "all"]).optional().describe("Default open (todo or doing)."),
        tag: z.string().max(40).optional(),
        search: z.string().max(100).optional().describe("Text to look for in titles and notes."),
        no_due_date: z.boolean().optional().describe("Only tasks without a due date."),
        limit: z.number().int().min(1).max(200).optional().describe("Default 50."),
      },
    },
    (a) =>
      run(async () => {
        let q = udb().from("tasks").select(TASK_FIELDS).is("parent_id", null);
        const status = a.status ?? "open";
        if (status === "open") q = q.neq("status", "done");
        if (status === "done") q = q.eq("status", "done");
        if (a.no_due_date) q = q.is("due_date", null);
        else if (a.from || a.to) {
          if (a.from) q = q.gte("due_date", a.from);
          if (a.to) q = q.lte("due_date", a.to);
        } else if (!a.search && !a.tag) {
          q = q.lte("due_date", addDays(appToday(), 7));
        }
        if (a.tag) q = q.contains("tags", [a.tag.replace(/^#/, "").toLowerCase()]);
        if (a.search) {
          // A filter built from a string, so the value is both stripped of
          // PostgREST's reserved characters and quoted the way PostgREST
          // quotes a value that contains them.
          const s = a.search.replace(/[%_,()*]/g, " ").trim();
          if (s) {
            const esc = s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
            q = q.or(`title.ilike."*${esc}*",notes.ilike."*${esc}*"`);
          }
        }
        const rows = must<TaskOut[]>(await q.order("due_date", { nullsFirst: false }).order("due_time", { nullsFirst: false }).limit(a.limit ?? 50));
        return { count: rows.length, tasks: rows.map(shortTask) };
      }),
  );

  // ── Tasks: change ──────────────────────────────────────────────────
  tool(
    "add_task",
    {
      title: "Add task",
      description:
        "Create a task. Either pass `text` in quick-add form (e.g. \"Gym tomorrow 7am #health !high every week\"; dates, times, " +
        "#tags, !priority and repeats are parsed out), or pass `title` with explicit fields. Explicit fields override parsed ones.",
      inputSchema: {
        text: z.string().max(500).optional().describe("Quick-add text."),
        title: z.string().max(300).optional(),
        due_date: dateArg.optional(),
        due_time: timeArg.optional(),
        priority: z.enum(PRIORITIES).optional(),
        tags: z.array(z.string().max(40)).max(20).optional(),
        notes: z.string().max(10_000).optional(),
        repeat: z.string().max(200).optional().describe("Repeat rule, e.g. \"daily\", \"weekdays\", \"every mon and wed\", \"monthly\"."),
      },
    },
    (a) =>
      run(async () => {
        if (a.text && !a.title) {
          const res = await quickAddRow(a.text, DEFAULT_FMT.order, DEFAULT_FMT, {
            ...(a.due_date ? { due_date: a.due_date } : {}),
            ...(a.due_time ? { due_time: a.due_time } : {}),
            ...(a.repeat ? { recurrence: a.repeat } : {}),
          });
          if (!res.ok) throw new Error(res.error);
          if (a.priority || a.tags || a.notes) {
            await updateTaskRow(res.id, { priority: a.priority, tags: a.tags, notes: a.notes });
          }
          await log("add_task", `Added “${res.title}” (${res.when})`);
          return { id: res.id, title: res.title, when: res.when };
        }
        if (!a.title) throw new Error("Pass `text` or `title`.");
        const id = await createTaskRow({
          title: a.title, due_date: a.due_date, due_time: a.due_time, priority: a.priority, tags: a.tags, notes: a.notes,
          ...(a.repeat ? { recurrence: a.repeat } : {}),
          reminder_offset: a.due_time ? 0 : undefined,
        });
        await log("add_task", `Added “${a.title.trim()}”${a.due_date ? ` for ${a.due_date}${a.due_time ? ` ${a.due_time}` : ""}` : ""}`);
        return { id, title: a.title.trim() };
      }),
  );

  tool(
    "update_task",
    {
      title: "Update task",
      description:
        "Change a task: title, notes, due date/time (null clears), priority, tags (replaces the list), repeat rule, or status. " +
        "Use complete_task to mark it done so repeating tasks create their next occurrence.",
      inputSchema: {
        id: idArg,
        title: z.string().max(300).optional(),
        notes: z.string().max(10_000).nullable().optional(),
        due_date: dateArg.nullable().optional(),
        due_time: timeArg.nullable().optional(),
        priority: z.enum(PRIORITIES).optional(),
        tags: z.array(z.string().max(40)).max(20).optional(),
        repeat: z.string().max(200).nullable().optional().describe("Repeat rule, or null to stop repeating."),
        status: z.enum(["todo", "doing"]).optional().describe("todo or doing (in progress)."),
      },
    },
    ({ id, repeat, ...rest }) =>
      run(async () => {
        const before = await taskTitle(id);
        await updateTaskRow(id, { ...rest, ...(repeat !== undefined ? { recurrence: repeat } : {}) });
        if (rest.status === "todo" || rest.status === "doing") {
          // Reopening a done task also removes the next occurrence it spawned.
          const { data } = await udb().from("tasks").select("spawned_next_id").eq("id", id).maybeSingle();
          if ((data as { spawned_next_id: string | null } | null)?.spawned_next_id) await setTaskDoneRow(id, false);
        }
        const detail = [
          rest.title !== undefined && rest.title.trim() !== before ? `renamed to “${rest.title.trim()}”` : null,
          rest.due_date !== undefined ? `due ${rest.due_date ?? "none"}${rest.due_time ? ` ${rest.due_time}` : ""}` : null,
          rest.due_date === undefined && rest.due_time !== undefined ? `time ${rest.due_time ?? "none"}` : null,
          rest.priority ? `priority ${rest.priority}` : null,
          rest.status ? `status ${rest.status}` : null,
          rest.tags ? `tags ${rest.tags.join(", ") || "none"}` : null,
          rest.notes !== undefined ? "notes" : null,
          repeat !== undefined ? `repeat ${repeat ?? "off"}` : null,
        ].filter(Boolean);
        await log("update_task", `Updated “${before}”: ${detail.join(", ") || "no changes"}`);
        return { ok: true, id };
      }),
  );

  tool(
    "complete_task",
    {
      title: "Complete task",
      description: "Mark a task done (or not done with done=false). Completing a repeating task creates its next occurrence.",
      inputSchema: { id: idArg, done: z.boolean().optional().describe("Default true.") },
    },
    ({ id, done = true }) =>
      run(async () => {
        const title = await taskTitle(id);
        const { spawnedDue } = await setTaskDoneRow(id, done);
        await log("complete_task", `${done ? "Completed" : "Reopened"} “${title}”${spawnedDue ? `; next one on ${spawnedDue}` : ""}`);
        return { ok: true, done, ...(spawnedDue ? { next_occurrence: spawnedDue } : {}) };
      }),
  );

  tool(
    "delete_task",
    {
      title: "Delete task",
      description: "Permanently delete a task and its subtasks. Confirm with the user first.",
      inputSchema: { id: idArg },
    },
    ({ id }) =>
      run(async () => {
        const rows = await deleteTaskRow(id);
        const main = rows.find((r) => r.id === id) as { title?: string } | undefined;
        if (!main) throw new Error("No task with that id.");
        await log("delete_task", `Deleted “${main.title}”${rows.length > 1 ? ` and ${rows.length - 1} subtask(s)` : ""}`);
        return { ok: true, deleted: rows.length };
      }),
  );

  tool(
    "move_overdue_to_today",
    {
      title: "Move overdue tasks to today",
      description:
        "Move every unfinished overdue task to today. This overwrites their due dates and the app has no undo for it, so " +
        "confirm first. The result lists each task's previous date, so you can put them back with update_task.",
      inputSchema: {},
    },
    () =>
      run(async () => {
        const rows = await moveOverdueRows();
        if (rows.length) await log("move_overdue_to_today", `Moved ${rows.length} overdue task(s) to today`);
        return { moved: rows.length, date: appToday(), previous: rows.map((r) => ({ id: r.id, from: r.due_date })) };
      }),
  );

  // ── Habits ─────────────────────────────────────────────────────────
  tool(
    "list_habits",
    {
      title: "List habits",
      description: "All active habits with whether each is due and done on a day (default today), and current streaks.",
      inputSchema: { date: dateArg.optional() },
    },
    ({ date }) => run(async () => ({ date: date ?? appToday(), habits: await habitsFor(date ?? appToday()) })),
  );

  tool(
    "set_habit",
    {
      title: "Check off habit",
      description: "Mark a habit done (or not done) for a day, default today. Dates in the future aren't allowed.",
      inputSchema: { habit_id: idArg, done: z.boolean().optional().describe("Default true."), date: dateArg.optional() },
    },
    ({ habit_id, done = true, date }) =>
      run(async () => {
        const day = date ?? appToday();
        if (day > appToday()) throw new Error("Can't check off a habit for a future day.");
        const { data } = await udb().from("habits").select("name").eq("id", habit_id).maybeSingle();
        if (!data) throw new Error("No habit with that id.");
        if (done) must(await udb().from("habit_logs").upsert({ habit_id, date: day }, { onConflict: "habit_id,date", ignoreDuplicates: true }));
        else must(await udb().from("habit_logs").delete().eq("habit_id", habit_id).eq("date", day));
        await log("set_habit", `${done ? "Checked off" : "Unchecked"} “${(data as { name: string }).name}” for ${day}`);
        return { ok: true, date: day, done };
      }),
  );

  // ── Goals ──────────────────────────────────────────────────────────
  tool(
    "list_goals",
    {
      title: "List goals",
      description: "Active goals with progress, and their milestones (with ids for set_milestone).",
      inputSchema: { include_inactive: z.boolean().optional().describe("Also paused, completed and dropped goals.") },
    },
    ({ include_inactive }) =>
      run(async () => {
        let q = udb().from("goals").select("id,title,category,type,target_value,current_value,unit,target_date,status");
        if (!include_inactive) q = q.eq("status", "active");
        const goals = must<(GoalRow & { status: string })[]>(await q.order("target_date", { nullsFirst: false }));
        const ids = goals.map((g) => g.id);
        const [milestones, linked] = ids.length
          ? await Promise.all([
              udb().from("goal_milestones").select("id,goal_id,title,done").in("goal_id", ids).order("sort_order").then(must<{ id: string; goal_id: string; title: string; done: boolean }[]>),
              udb().from("tasks").select("goal_id,status").in("goal_id", ids).then(must<{ goal_id: string; status: string }[]>),
            ])
          : [[], []];
        const today = appToday();
        return goals.map((g) => {
          const ms = milestones.filter((m) => m.goal_id === g.id);
          const lt = linked.filter((t) => t.goal_id === g.id);
          const view = buildGoalView(
            g,
            { done: ms.filter((m) => m.done).length, total: ms.length },
            { done: lt.filter((t) => t.status === "done").length, total: lt.length },
            today,
          );
          return {
            id: g.id, title: g.title, status: g.status, type: g.type, percent: view.pct, summary: view.meta,
            ...(g.type === "numeric" ? { current_value: Number(g.current_value), target_value: Number(g.target_value), unit: g.unit } : {}),
            ...(ms.length ? { milestones: ms.map((m) => ({ id: m.id, title: m.title, done: m.done })) } : {}),
          };
        });
      }),
  );

  tool(
    "update_goal_progress",
    {
      title: "Update goal progress",
      description: "Set the current value of a numeric goal (e.g. books read, money saved).",
      inputSchema: { goal_id: idArg, current_value: z.number().finite() },
    },
    ({ goal_id, current_value }) =>
      run(async () => {
        const { data } = await udb().from("goals").select("title,type,unit").eq("id", goal_id).maybeSingle();
        const g = data as { title: string; type: string; unit: string | null } | null;
        if (!g) throw new Error("No goal with that id.");
        if (g.type !== "numeric") throw new Error("Only numeric goals have a value. Use set_milestone or complete linked tasks instead.");
        must(await udb().from("goals").update({ current_value }).eq("id", goal_id));
        await log("update_goal_progress", `Set “${g.title}” to ${current_value}${g.unit ? ` ${g.unit}` : ""}`);
        return { ok: true };
      }),
  );

  tool(
    "set_milestone",
    {
      title: "Tick goal milestone",
      description: "Mark a goal milestone done or not done. Milestone ids come from list_goals.",
      inputSchema: { milestone_id: idArg, done: z.boolean().optional().describe("Default true.") },
    },
    ({ milestone_id, done = true }) =>
      run(async () => {
        const { data } = await udb().from("goal_milestones").select("title").eq("id", milestone_id).maybeSingle();
        if (!data) throw new Error("No milestone with that id.");
        must(await udb().from("goal_milestones").update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", milestone_id));
        await log("set_milestone", `${done ? "Ticked" : "Unticked"} milestone “${(data as { title: string }).title}”`);
        return { ok: true };
      }),
  );

  // ── Journal ────────────────────────────────────────────────────────
  tool(
    "get_journal",
    {
      title: "Get journal entry",
      description: "The journal entry (went well, improve, notes, mood 1–5) for a day, default today.",
      inputSchema: { date: dateArg.optional() },
    },
    ({ date }) => run(async () => ({ date: date ?? appToday(), entry: await journalFor(date ?? appToday()) })),
  );

  tool(
    "save_journal",
    {
      title: "Save journal entry",
      description:
        "Write the day's journal (default today). Only the fields you pass change. Mood (1–5) is also logged on the Mood tracker.",
      inputSchema: {
        date: dateArg.optional(),
        went_well: z.string().max(2000).optional(),
        improve: z.string().max(2000).optional(),
        notes: z.string().max(5000).optional(),
        mood: z.number().int().min(1).max(5).optional(),
      },
    },
    ({ date, mood, ...fields }) =>
      run(async () => {
        const day = date ?? appToday();
        if (day > appToday()) throw new Error("Can't write a journal entry for a future day.");
        const values = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v!.trim() || null]));
        if (Object.keys(values).length) {
          must(await udb().from("journal_entries").upsert({ date: day, ...values, updated_at: new Date().toISOString() }, { onConflict: "user_id,date" }));
        }
        if (mood !== undefined) {
          const metricId = await moodMetricId(true);
          must(await udb().from("metric_logs").upsert({ metric_id: metricId, date: day, value: mood }, { onConflict: "metric_id,date" }));
        }
        const parts = [...Object.keys(values).map((k) => k.replace("_", " ")), ...(mood !== undefined ? [`mood ${mood}/5`] : [])];
        if (!parts.length) throw new Error("Nothing to save.");
        await log("save_journal", `Journal for ${day}: ${parts.join(", ")}`);
        return { ok: true, date: day };
      }),
  );

  tool(
    "get_recent_ai_activity",
    {
      title: "Recent AI changes",
      description: "The latest changes made to Yearlong by connected AI apps (which app, what, when).",
      inputSchema: { limit: z.number().int().min(1).max(100).optional().describe("Default 20.") },
    },
    ({ limit }) =>
      run(async () =>
        must(await udb().from("agent_activity").select("client_name,tool,summary,created_at").order("created_at", { ascending: false }).limit(limit ?? 20)),
      ),
  );

  // ── Prompts ────────────────────────────────────────────────────────
  server.registerPrompt(
    "morning_checkin",
    {
      title: "Morning check-in",
      description: "Review yesterday, plan today's tasks, check habits and save a journal entry.",
    },
    () => ({ messages: [{ role: "user", content: { type: "text", text: MORNING_PROMPT } }] }),
  );

  return server;
}
