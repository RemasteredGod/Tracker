import { TaskRow } from "@/components/dashboard/interactive";
import { initFormat } from "@/lib/format";
import { MoveOverdueButton } from "@/components/move-overdue";
import { QuickAddInline } from "@/components/quick-add";
import { SetupNotice } from "@/components/setup-notice";
import { Empty, Page, PageTitle, TabLinks, withParams } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { addDays, appTimeZone, formatShortDate, zoned, zonedMidnight } from "@/lib/dates";
import { SetupError, db, must } from "@/lib/supabase";
import { compareTasks, goalTitles, subtaskCounts, TASK_COLS, toTaskView } from "@/lib/tasks";
import type { TaskRow as Row, TaskView } from "@/lib/types";
import { Board } from "./board";
import { TaskDetail } from "./task-detail";
import { TaskFilters } from "./task-filters";

export const metadata = { title: "Tasks - Yearlong" };

type Params = { view?: string; q?: string; tag?: string; priority?: string; goal?: string; hide?: string; task?: string };
const VIEWS = ["list", "today", "upcoming", "board"] as const;
type View = (typeof VIEWS)[number];

interface Group {
  key: string;
  label: string;
  tone?: "warn";
  tasks: TaskView[];
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  await initFormat();
  await requireSession();
  const params = await searchParams;
  const view: View = VIEWS.includes(params.view as View) ? (params.view as View) : "list";
  const hideDone = params.hide === "done";
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;

  let open: Row[], done: Row[], goals: Awaited<ReturnType<typeof goalTitles>>;
  try {
    const sb = db();
    [open, done, goals] = await Promise.all([
      sb.from("tasks").select(TASK_COLS).is("parent_id", null).neq("status", "done").limit(2000).then(must<Row[]>),
      sb.from("tasks").select(TASK_COLS).is("parent_id", null).eq("status", "done")
        .gte("completed_at", zonedMidnight(addDays(today, -7), tz).toISOString()).order("completed_at", { ascending: false }).limit(200)
        .then(must<Row[]>),
      goalTitles(),
    ]);
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }

  const allTags = [...new Set([...open, ...done].flatMap((t) => t.tags ?? []))].sort();
  const q = params.q?.trim().toLowerCase();
  const matches = (t: Row) =>
    (!q || t.title.toLowerCase().includes(q) || (t.notes ?? "").toLowerCase().includes(q) || t.tags.some((g) => g.includes(q))) &&
    (!params.tag || t.tags.includes(params.tag)) &&
    (!params.priority || t.priority === params.priority) &&
    (!params.goal || t.goal_id === params.goal);

  const openF = open.filter(matches).sort(compareTasks);
  const doneF = done.filter(matches);
  const ids = [...openF, ...doneF].map((t) => t.id);
  const subtasks = await subtaskCounts(ids);
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));
  const v = (t: Row) => toTaskView(t, today, { goalTitle, subtasks });

  // Selected task for the details panel
  let selected: { task: Row; subtasks: Row[] } | null = null;
  if (params.task) {
    const [task] = must<Row[]>(await db().from("tasks").select(TASK_COLS).eq("id", params.task).limit(1));
    if (task) {
      const subs = must<Row[]>(await db().from("tasks").select(TASK_COLS).eq("parent_id", task.id).order("created_at"));
      selected = { task, subtasks: subs };
    }
  }

  const base = "/tasks";
  const link = (o: Record<string, string | null>) => withParams(base, params, o);

  // Groups per view
  let groups: Group[] = [];
  const doneToday = doneF.filter((t) => t.completed_at && zoned(new Date(t.completed_at), tz).iso === today);
  if (view === "list") {
    groups = [
      { key: "overdue", label: "Overdue", tone: "warn", tasks: openF.filter((t) => t.due_date && t.due_date < today).map(v) },
      { key: "today", label: "Today", tasks: openF.filter((t) => t.due_date === today).map(v) },
      { key: "upcoming", label: "Upcoming", tasks: openF.filter((t) => t.due_date && t.due_date > today).map(v) },
      { key: "nodate", label: "No date", tasks: openF.filter((t) => !t.due_date).map(v) },
      ...(hideDone ? [] : [{ key: "done", label: "Done, last 7 days", tasks: doneF.map(v) }]),
    ];
  } else if (view === "today") {
    groups = [
      { key: "overdue", label: "Overdue", tone: "warn", tasks: openF.filter((t) => t.due_date && t.due_date < today).map(v) },
      { key: "today", label: `Today · ${formatShortDate(today)}`, tasks: openF.filter((t) => t.due_date === today).map(v) },
      ...(hideDone ? [] : [{ key: "done", label: "Done today", tasks: doneToday.map(v) }]),
    ];
  } else if (view === "upcoming") {
    const byDay = new Map<string, Row[]>();
    for (const t of openF) {
      if (!t.due_date || t.due_date <= today) continue;
      const key = t.due_date <= addDays(today, 14) ? t.due_date : "later";
      byDay.set(key, [...(byDay.get(key) ?? []), t]);
    }
    groups = [...byDay.entries()]
      .sort(([a], [b]) => (a === "later" ? 1 : b === "later" ? -1 : a < b ? -1 : 1))
      .map(([key, ts]) => ({
        key,
        label: key === "later" ? "Later" : key === addDays(today, 1) ? `Tomorrow · ${formatShortDate(key)}` : formatShortDate(key),
        tasks: ts.map(v),
      }));
  }
  groups = groups.filter((g) => g.tasks.length);

  const openCount = openF.length;
  const doneCount = doneF.length;
  const overdueCount = openF.filter((t) => t.due_date && t.due_date < today).length;
  const dueByToday = openF.filter((t) => t.due_date && t.due_date <= today).length;
  const upcomingCount = openF.filter((t) => t.due_date && t.due_date > today).length;

  return (
    <div className="flex min-h-dvh">
      <Page className="flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle sub={`${dueByToday} due by today · ${overdueCount} overdue · ${upcomingCount} upcoming`}>Tasks</PageTitle>
          <TabLinks
            label="Task views"
            items={VIEWS.map((key) => ({
              label: key === "board" ? "Board" : key === "list" ? "All" : key[0].toUpperCase() + key.slice(1),
              href: link({ view: key === "list" ? null : key, task: null }),
              active: view === key,
            }))}
          />
        </header>

        <TaskFilters
          q={params.q ?? ""}
          tag={params.tag ?? ""}
          priority={params.priority ?? ""}
          goal={params.goal ?? ""}
          hideDone={hideDone}
          tags={allTags}
          goals={goals.filter((g) => g.status === "active" || g.id === params.goal)}
          summary={`${openCount} open · ${doneCount} done`}
        />

        <QuickAddInline />

        {view === "board" ? (
          <Board
            columns={[
              { status: "todo", label: "To do", tasks: openF.filter((t) => t.status === "todo").map(v) },
              { status: "doing", label: "In progress", tasks: openF.filter((t) => t.status === "doing").map(v) },
              { status: "done", label: "Done", tasks: hideDone ? [] : doneF.map(v) },
            ]}
            hrefs={Object.fromEntries([...openF, ...doneF].map((t) => [t.id, link({ task: t.id })]))}
          />
        ) : groups.length ? (
          <div className="flex flex-col">
            <div className="hidden grid-cols-[1fr_auto] border-b border-edge pt-1 pb-2 text-[13px] text-dim min-[900px]:grid">
              <span className="pl-9">Task</span>
              <span className="flex gap-3">
                <span className="w-24 text-right">Tag</span>
                <span className="w-20 text-right">Due</span>
                <span className="w-11 text-center">Priority</span>
              </span>
            </div>
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                <div className={`flex items-center justify-between pt-5 pb-1 text-[17px] font-bold ${g.tone === "warn" ? "text-warn" : "text-ink"}`}>
                  <span>{g.label}</span><span className="font-mono text-[13px] font-semibold text-muted">{g.tasks.length}</span>
                  {g.key === "overdue" && g.tasks.length > 0 && <MoveOverdueButton />}
                </div>
                {g.tasks.map((t, i) => (
                  <div key={t.id} className="contents">
                    <div className="hidden sm:block">
                      <TaskRow task={t} variant="full" href={link({ task: t.id })} selected={t.id === params.task} last={i === g.tasks.length - 1} />
                    </div>
                    <div className="sm:hidden">
                      <TaskRow task={t} variant="phone" href={link({ task: t.id })} last={i === g.tasks.length - 1} />
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        ) : (
          <Empty>{q || params.tag || params.priority || params.goal ? "No tasks match these filters." : "No tasks here. Add one above."}</Empty>
        )}

      </Page>

      {selected && (
        <TaskDetail
          key={selected.task.id + (selected.task.updated_at ?? "")}
          task={selected.task}
          subtasks={selected.subtasks}
          goals={goals}
          closeHref={link({ task: null })}
        />
      )}
    </div>
  );
}
