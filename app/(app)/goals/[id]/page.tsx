import Link from "next/link";
import { initFormat } from "@/lib/format";
import { notFound } from "next/navigation";
import { Diamond } from "@/components/diamond";
import { SetupNotice } from "@/components/setup-notice";
import { CardTitle, Page } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { diffDays, formatDayMonth, type ISODate } from "@/lib/dates";
import { loadGoal } from "@/lib/goals-data";
import { SetupError } from "@/lib/supabase";
import { dueLabels } from "@/lib/tasks";
import { GoalActions } from "../goal-forms";
import { LinkTaskForm, MilestoneList, Reflection, UnlinkButton, UpdateProgress } from "./goal-detail";

export const metadata = { title: "Goal - Yearlong" };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const TYPE_LABEL = { milestone: "Milestones", numeric: "Number", tasks: "Linked tasks" } as const;
const TF_LABEL: Record<string, string> = { yearly: "Year", quarterly: "Quarter", monthly: "Month", weekly: "Week" };
const fmtNum = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
const cardCls = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card";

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
    <figure className="m-0 flex flex-col gap-2 border-t border-rule pt-4">
      <figcaption className="flex flex-wrap items-center gap-4 text-[12.5px] text-dim">
        <span className="font-semibold text-muted">Progress over time</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 bg-done" />Progress</span>
        {target && <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t border-dashed border-dim" />On pace</span>}
        <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-accent" />Today</span>
      </figcaption>
      <svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`Progress from ${formatDayMonth(created)} to ${formatDayMonth(today)}`}>
        {[0, 50, 100].map((p) => (
          <line key={p} x1={0} x2={W} y1={y(p)} y2={y(p)} stroke="var(--color-rule)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {target && <line x1={x(created)} y1={y(0)} x2={x(target)} y2={y(100)} stroke="var(--color-dim)" strokeDasharray="4 4" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
        <path d={path} fill="none" stroke="var(--color-done)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <line x1={x(today)} x2={x(today)} y1={0} y2={H} stroke="var(--color-accent)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[12px] text-dim">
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

  // Big "19 / 24" figure for the progress card.
  const cur = Number(goal.current_value) || 0;
  const tgt = Number(goal.target_value) || 0;
  const currency = !!goal.unit && /^[₹$€£¥]$/.test(goal.unit);
  const big =
    goal.type === "numeric"
      ? { value: currency ? `${goal.unit}${fmtNum(cur)} / ${goal.unit}${fmtNum(tgt)}` : `${fmtNum(cur)} / ${fmtNum(tgt)}`, unit: currency ? "" : goal.unit ?? "" }
      : goal.type === "tasks"
        ? { value: `${linked.length - openLinked} / ${linked.length}`, unit: "linked tasks" }
        : { value: `${milestones.filter((m) => m.done).length} / ${milestones.length}`, unit: "milestones" };

  const tag = "rounded-[6px] px-[9px] py-0.5 text-[13px] font-semibold";

  return (
    <Page className="max-w-[1320px]">
      <Link href="/goals" className="inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-muted hover:text-ink">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        Goals
      </Link>

      {goal.status === "completed" && (
        <div role="status" className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl bg-hivis px-5 py-4 text-hivis-ink">
          <span className="flex items-center gap-2 text-[17px] font-extrabold"><Diamond size={20} round done color="var(--color-hivis-ink)" /> Goal completed</span>
          <span className="text-[14px] font-semibold">{progress}{data.targetLabel ? ` · target ${data.targetLabel}` : ""}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 min-[1280px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-[18px]">
          <header className="flex flex-col gap-3">
            <div className="flex items-start gap-4">
              <div className="flex min-w-0 flex-1 flex-col">
                <h1 className="font-cond m-0 text-[34px] leading-none sm:text-[40px]">{goal.title}</h1>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className={`${tag} ${goal.status === "completed" ? "bg-hivis text-hivis-ink" : "bg-solid text-solid-ink"}`}>{cap(goal.status)}</span>
                  <span className={`${tag} bg-active`}>{cap(goal.category)}</span>
                  <span className={`${tag} bg-active`}>{TF_LABEL[goal.timeframe] ?? cap(goal.timeframe)}</span>
                  <span className={`${tag} bg-active`}>{TYPE_LABEL[goal.type]}</span>
                </div>
              </div>
              <GoalActions
                id={goal.id}
                title={goal.title}
                status={goal.status}
                initial={{
                  title: goal.title, description: goal.description ?? "", category: goal.category, type: goal.type,
                  timeframe: goal.timeframe, target_date: goal.target_date ?? "", target_value: goal.target_value?.toString() ?? "",
                  current_value: String(goal.current_value ?? 0), unit: goal.unit ?? "",
                }}
              />
            </div>
            {goal.description && <p className="m-0 max-w-[60ch] text-muted">{goal.description}</p>}
          </header>

          <section aria-label="Progress" className={`${cardCls} gap-4 px-[22px] py-5`}>
            <div>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <span className="font-cond text-[56px] leading-[.82] break-all sm:text-[84px]">{big.value}</span>
                {big.unit && <span className="pb-1.5 text-[16px] text-muted">{big.unit}</span>}
                <span className="font-cond ml-auto text-[40px] leading-none text-blue">{pct}%</span>
              </div>
              <div className="mt-4 mb-2.5 h-2.5 overflow-hidden rounded-[5px] bg-active" aria-hidden="true">
                <div className="h-full rounded-[5px] bg-done" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[14px] text-muted">
                <span>{data.targetLabel ? `Target date ${data.targetLabel}` : "No target date"}</span>
                <span className="flex flex-wrap gap-x-3">
                  {ahead !== null && goal.status === "active" && (
                    <span className={ahead >= 0 ? "text-muted" : "text-accent-hover"}>
                      {ahead >= 0 ? `${ahead} pts ahead of pace` : `${-ahead} pts behind pace`}
                    </span>
                  )}
                  {data.daysLeft !== null && goal.status !== "completed" && (
                    <b className={data.daysLeft < 0 ? "text-accent-hover" : "text-ink"}>
                      {data.daysLeft < 0 ? `${-data.daysLeft} days over` : `${data.daysLeft} days left`}
                    </b>
                  )}
                </span>
              </div>
            </div>
            {goal.type === "numeric" ? (
              <UpdateProgress id={goal.id} current={cur} target={tgt} unit={goal.unit} />
            ) : history.length > 1 ? (
              <PaceChart history={history} created={data.created} target={goal.target_date} today={data.today} />
            ) : null}
          </section>

          {goal.type === "milestone" && (
            <section aria-label="Milestones" className={`${cardCls} pt-1.5`}>
              <MilestoneList goalId={goal.id} milestones={milestones.map((m) => ({ ...m, doneLabel: m.done_at ? formatDayMonth(m.done_at.slice(0, 10)) : null }))} />
            </section>
          )}
        </div>

        <aside aria-label="Goal side panel" className="flex flex-col gap-4">
          <section aria-labelledby="goal-linked" className={cardCls}>
            <div className="flex items-baseline justify-between gap-3 px-[18px] py-3">
              <CardTitle id="goal-linked">Linked tasks</CardTitle>
              <span className="text-[13px] text-dim">{openLinked} open · {linked.length - openLinked} done</span>
            </div>
            {linked.length ? (
              <ul className="flex flex-col">
                {linked.map((t) => (
                  <li key={t.id} className="group flex min-h-11 items-center gap-2.5 border-t border-rule pr-2 pl-[18px]">
                    <Diamond size={18} done={t.status === "done"} />
                    <Link href={`/tasks?task=${t.id}`} className={`min-w-0 flex-1 truncate hover:text-blue ${t.status === "done" ? "text-dim line-through" : ""}`}>{t.title}</Link>
                    <span className="text-[12.5px] text-dim">{dueLabels(t, data.today).short}</span>
                    <UnlinkButton taskId={t.id} title={t.title} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-rule px-[18px] py-3 text-[13px] text-dim">No tasks linked yet.</p>
            )}
            {unlinked.length > 0 && (
              <div className="border-t border-rule px-[18px] py-3">
                <LinkTaskForm goalId={goal.id} tasks={unlinked} />
              </div>
            )}
          </section>

          <section aria-labelledby="goal-details" className={cardCls}>
            <CardTitle id="goal-details" className="px-[18px] py-3">Details</CardTitle>
            <dl className="m-0 grid grid-cols-[110px_1fr] gap-y-2 border-t border-rule px-[18px] py-3 text-[14px]">
              <dt className="text-dim">Type</dt><dd className="m-0">{TYPE_LABEL[goal.type]}</dd>
              <dt className="text-dim">Timeframe</dt><dd className="m-0">{cap(goal.timeframe)}</dd>
              <dt className="text-dim">Target date</dt><dd className="m-0">{data.targetLabel ?? "—"}</dd>
              <dt className="text-dim">Created</dt><dd className="m-0">{data.createdLabel}</dd>
            </dl>
          </section>

          <section aria-labelledby="goal-reflection" className={`${cardCls} gap-2 px-[18px] pt-3 pb-4`}>
            <CardTitle id="goal-reflection">Reflection</CardTitle>
            {goal.status === "completed" || goal.reflection ? (
              <Reflection id={goal.id} initial={goal.reflection ?? ""} />
            ) : (
              <p className="m-0 text-[13px] text-dim">A short note opens here when you mark this goal completed.</p>
            )}
          </section>
        </aside>
      </div>
    </Page>
  );
}
