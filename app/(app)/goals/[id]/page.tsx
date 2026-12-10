import Link from "next/link";
import { initFormat } from "@/lib/format";
import { notFound } from "next/navigation";
import { Diamond } from "@/components/diamond";
import { SetupNotice } from "@/components/setup-notice";
import { Card, Chip, Page, ProgressBar } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { diffDays, formatDayMonth, type ISODate } from "@/lib/dates";
import { loadGoal } from "@/lib/goals-data";
import { SetupError } from "@/lib/supabase";
import { dueLabels } from "@/lib/tasks";
import { EditGoalButton, GoalStatusButton } from "../goal-forms";
import { DeleteGoalButton, LinkTaskForm, MilestoneList, NumericUpdate, Reflection, UnlinkButton } from "./goal-detail";

export const metadata = { title: "Goal - Yearlong" };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const TYPE_LABEL = { milestone: "Milestones", numeric: "Number", tasks: "Linked tasks" } as const;

function PaceChart({ history, created, target, today }: { history: { date: ISODate; pct: number }[]; created: ISODate; target: ISODate | null; today: ISODate }) {
  const end = target && target > today ? target : today;
  const span = Math.max(1, diffDays(created, end));
  const W = 600;
  const H = 160;
  const x = (d: ISODate) => (Math.max(0, diffDays(created, d)) / span) * W;
  const y = (p: number) => H - (p / 100) * H;
  // Step line: progress holds until the next completion.
  let path = "";
  history.forEach((pt, i) => {
    path += i === 0 ? `M${x(pt.date)},${y(pt.pct)}` : `H${x(pt.date)}V${y(pt.pct)}`;
  });
  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className="flex items-center gap-4 text-[11px] text-muted">
        <span>Progress over time</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-done" />Progress</span>
        {target && <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t border-dashed border-dim" />On pace</span>}
      </figcaption>
      <svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`Progress from ${formatDayMonth(created)} to ${formatDayMonth(today)}`}>
        {[0, 50, 100].map((p) => (
          <line key={p} x1={0} x2={W} y1={y(p)} y2={y(p)} stroke="var(--color-rule)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {target && <line x1={x(created)} y1={y(0)} x2={x(target)} y2={y(100)} stroke="var(--color-dim)" strokeDasharray="4 4" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
        <path d={path} fill="none" stroke="var(--color-done)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <line x1={x(today)} x2={x(today)} y1={0} y2={H} stroke="var(--color-ghost-2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between font-mono text-[10px] text-dim">
        <span>{formatDayMonth(created)}</span>
        <span>today</span>
        <span>{formatDayMonth(end)}</span>
      </div>
    </figure>
  );
}

export default async function GoalPage({ params }: { params: Promise<{ id: string }> }) {
  await initFormat();
  await requireSession();
  const { id } = await params;
  let data: Awaited<ReturnType<typeof loadGoal>>;
  try {
    data = await loadGoal(id);
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }
  if (!data) notFound();
  const { goal, milestones, linked, unlinked, pct, progress, expected, history } = data;
  const ahead = expected !== null ? pct - expected : null;
  const openLinked = linked.filter((t) => t.status !== "done").length;

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-muted">
        <Link href="/goals" className="hover:text-ink">Goals</Link>
        <span className="text-ghost-2">/</span>
        <span className="truncate text-ink">{goal.title}</span>
      </nav>

      {goal.status === "completed" && (
        <div role="status" className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl bg-done px-5 py-4 text-done-ink">
          <span className="flex items-center gap-2 text-[17px] font-bold"><Diamond size={20} done color="var(--color-done-ink)" /> Goal completed</span>
          <span className="text-[14px] font-medium">{progress}{data.targetLabel ? ` · target ${data.targetLabel}` : ""}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 min-[1280px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <header className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <h1 className="text-[30px] leading-[1.1] font-bold tracking-[-0.01em]" style={{ fontStretch: "110%" }}>{goal.title}</h1>
                <div className="flex flex-wrap gap-1.5">
                  <Chip tone={goal.status === "active" ? "accent" : goal.status === "paused" ? "med" : "default"}>{cap(goal.status)}</Chip>
                  <Chip>{cap(goal.category)}</Chip>
                  <Chip>{cap(goal.timeframe)}</Chip>
                  <Chip>{TYPE_LABEL[goal.type]}</Chip>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <EditGoalButton
                  id={goal.id}
                  initial={{
                    title: goal.title, description: goal.description ?? "", category: goal.category, type: goal.type,
                    timeframe: goal.timeframe, target_date: goal.target_date ?? "", target_value: goal.target_value?.toString() ?? "",
                    current_value: String(goal.current_value ?? 0), unit: goal.unit ?? "",
                  }}
                />
                {goal.status === "active" && <GoalStatusButton id={goal.id} status="paused" label="Pause" />}
                {goal.status === "paused" && <GoalStatusButton id={goal.id} status="active" label="Resume" variant="secondary" />}
                {goal.status !== "completed" && <GoalStatusButton id={goal.id} status="completed" label="Complete" variant="primary" />}
                {(goal.status === "completed" || goal.status === "dropped") && <GoalStatusButton id={goal.id} status="active" label="Reopen" />}
                <DeleteGoalButton id={goal.id} title={goal.title} />
              </div>
            </div>
            {goal.description && <p className="max-w-2xl text-muted">{goal.description}</p>}
          </header>

          <Card label="Progress" className="gap-4 p-5">
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div className="flex flex-col">
                <span className="font-mono text-4xl font-medium tracking-[-0.02em]">{pct}%</span>
                <span className="text-xs text-muted">{progress}</span>
              </div>
              {data.targetLabel && (
                <div className="flex flex-col text-xs">
                  <span className="text-muted">Target {data.targetLabel}</span>
                  <span className={data.daysLeft! < 0 ? "text-warn" : "text-dim"}>
                    {data.daysLeft! < 0 ? `${-data.daysLeft!} days over` : `${data.daysLeft} days left`}
                  </span>
                </div>
              )}
              {ahead !== null && goal.status === "active" && (
                <span className={`text-xs ${ahead >= 0 ? "text-done" : "text-warn-ink"}`}>
                  {ahead >= 0 ? `${ahead} pts ahead of pace` : `${-ahead} pts behind pace`}
                </span>
              )}
            </div>
            <ProgressBar pct={pct} />
            {goal.type === "numeric" ? (
              <NumericUpdate id={goal.id} current={Number(goal.current_value) || 0} target={Number(goal.target_value) || 0} unit={goal.unit} />
            ) : history.length > 1 ? (
              <PaceChart history={history} created={data.created} target={goal.target_date} today={data.today} />
            ) : null}
          </Card>

          {goal.type === "milestone" && (
            <Card label="Milestones" className="gap-2 p-5">
              <MilestoneList goalId={goal.id} milestones={milestones.map((m) => ({ ...m, doneLabel: m.done_at ? formatDayMonth(m.done_at.slice(0, 10)) : null }))} />
            </Card>
          )}
        </div>

        <aside aria-label="Goal side panel" className="flex flex-col gap-5">
          <Card label="Linked tasks" className="gap-2 p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Linked tasks</h2>
              <span className="font-mono text-[11px] text-dim">{openLinked} open · {linked.length - openLinked} done</span>
            </div>
            {linked.length ? (
              <ul className="flex flex-col">
                {linked.map((t, i) => (
                  <li key={t.id} className={`group flex min-h-10 items-center gap-2 ${i < linked.length - 1 ? "border-b border-rule" : ""}`}>
                    <Diamond size={16} done={t.status === "done"} color={t.status === "done" ? undefined : "var(--color-dim)"} />
                    <Link href={`/tasks?task=${t.id}`} className={`min-w-0 flex-1 truncate hover:text-accent-hover ${t.status === "done" ? "text-dim line-through" : ""}`}>{t.title}</Link>
                    <span className="font-mono text-[11px] text-dim">{dueLabels(t, data.today).short}</span>
                    <UnlinkButton taskId={t.id} title={t.title} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-2 text-[13px] text-dim">No tasks linked yet.</p>
            )}
            <LinkTaskForm goalId={goal.id} tasks={unlinked} />
          </Card>

          <Card label="Details" className="gap-2 p-5">
            <h2 className="font-semibold">Details</h2>
            <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-[13px]">
              <dt className="text-dim">Type</dt><dd>{TYPE_LABEL[goal.type]}</dd>
              <dt className="text-dim">Timeframe</dt><dd>{cap(goal.timeframe)}</dd>
              <dt className="text-dim">Target date</dt><dd>{data.targetLabel ?? "—"}</dd>
              <dt className="text-dim">Created</dt><dd>{data.createdLabel}</dd>
            </dl>
          </Card>

          <Card label="Reflection" className="gap-2 p-5">
            <h2 className="font-semibold">Reflection</h2>
            {goal.status === "completed" || goal.reflection ? (
              <Reflection id={goal.id} initial={goal.reflection ?? ""} />
            ) : (
              <p className="text-[13px] text-dim">A short note opens here when you mark this goal completed.</p>
            )}
          </Card>
        </aside>
      </div>
    </Page>
  );
}
