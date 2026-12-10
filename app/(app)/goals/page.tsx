import Link from "next/link";
import { initFormat } from "@/lib/format";
import { ProgressTabs } from "@/components/shell/nav";
import { SetupNotice } from "@/components/setup-notice";
import { CardTitle, Empty, Page, PageTitle } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { loadGoalCards, type GoalCard } from "@/lib/goals-data";
import { SetupError } from "@/lib/supabase";
import { GoalStatusButton, NewGoalButton } from "./goal-forms";

export const metadata = { title: "Goals - Yearlong" };

const TIMEFRAMES = ["yearly", "quarterly", "monthly", "weekly"] as const;
const STATUSES = ["active", "paused", "completed", "dropped"] as const;
/** Default status filter: active goals in the list, paused and completed in the side column. */
const DEFAULT_STATUS = "active";
const TF_LABEL: Record<string, string> = { all: "All", yearly: "Year", quarterly: "Quarter", monthly: "Month", weekly: "Week" };
const TYPE_LABEL = { milestone: "Milestones", numeric: "Number", tasks: "Task-linked" } as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Chevron() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-faint">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** One goal row: big condensed percentage, meta line, title, blue progress bar, detail line. */
function GoalRow({ g, first }: { g: GoalCard; first: boolean }) {
  const meta = [cap(g.category), TF_LABEL[g.timeframe] ?? cap(g.timeframe), g.target ? `by ${g.target}` : "No target date"].join(" · ");
  return (
    <article className={`group relative flex items-center gap-4 px-4 py-4 sm:gap-[22px] sm:px-[22px] sm:py-5 ${first ? "" : "border-t border-rule"} ${g.status === "dropped" ? "opacity-70" : ""}`}>
      <span className="font-cond w-[64px] shrink-0 text-[38px] leading-[.9] sm:w-[88px] sm:text-[50px]">{g.pct}%</span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[12.5px] font-semibold text-dim">{meta}</span>
        <Link href={`/goals/${g.id}`} className="mt-px mb-2 text-[17px] leading-snug font-bold after:absolute after:inset-0 group-hover:text-blue sm:text-[19px]">
          {g.title}
        </Link>
        <div className="h-2 overflow-hidden rounded-[4px] bg-active" aria-hidden="true">
          <div className="h-full rounded-[4px] bg-done" style={{ width: `${Math.max(0, Math.min(100, g.pct))}%` }} />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-muted">
          <span>{TYPE_LABEL[g.type]} · {g.progress}</span>
          {g.status === "paused" && <span className="text-dim">paused {g.statusDate}</span>}
          {g.status === "completed" && <span className="text-dim">completed {g.statusDate}</span>}
          {g.status === "dropped" && <span className="text-dim">dropped {g.statusDate}</span>}
          {g.status === "active" && g.type !== "tasks" && g.daysLeft !== null && (
            <span className={g.daysLeft < 0 ? "font-semibold text-accent-hover" : "text-dim"}>
              {g.daysLeft < 0 ? `${-g.daysLeft} days over` : `${g.daysLeft} days left`}
            </span>
          )}
        </div>
      </div>
      {g.status === "paused" && (
        <span className="relative z-10 shrink-0"><GoalStatusButton id={g.id} status="active" label="Resume" /></span>
      )}
      <Chevron />
    </article>
  );
}

/** Round hi-vis check: completed goals only. */
function DoneMark() {
  return (
    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-hivis">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--color-hivis-ink)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
  );
}

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ tf?: string; status?: string }> }) {
  await initFormat();
  await requireSession();
  const params = await searchParams;
  const tf = TIMEFRAMES.includes(params.tf as (typeof TIMEFRAMES)[number]) ? params.tf! : "all";
  const statuses = (params.status ?? DEFAULT_STATUS).split(",").filter((s) => STATUSES.includes(s as (typeof STATUSES)[number]));

  let goals: GoalCard[];
  try {
    goals = await loadGoalCards();
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }

  const inTf = goals.filter((g) => tf === "all" || g.timeframe === tf);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, inTf.filter((g) => g.status === s).length]));
  const shown = inTf.filter((g) => statuses.includes(g.status));
  const href = (o: { tf?: string; status?: string[] }) => {
    const p = new URLSearchParams();
    const t = o.tf ?? tf;
    if (t !== "all") p.set("tf", t);
    const s = (o.status ?? statuses).join(",");
    if (s !== DEFAULT_STATUS) p.set("status", s);
    return `/goals${p.size ? `?${p}` : ""}`;
  };

  // Side column: whatever the main list isn't already showing.
  const completed = statuses.includes("completed") ? [] : inTf.filter((g) => g.status === "completed");
  const paused = statuses.includes("paused") ? [] : inTf.filter((g) => g.status === "paused");
  const summary = [`${counts.active} active`, `${counts.paused} paused`, `${counts.completed} completed`].join(" · ");
  const pill = (on: boolean) =>
    `flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] ${on ? "bg-solid font-bold text-solid-ink" : "border border-edge-2 bg-card font-semibold text-ink hover:bg-raised"}`;

  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Goals</PageTitle>
        <NewGoalButton />
      </header>

      <ProgressTabs />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div role="tablist" aria-label="Timeframe" className="flex max-w-full gap-1.5 overflow-x-auto">
          {["all", ...TIMEFRAMES].map((t) => (
            <Link key={t} role="tab" aria-selected={tf === t} href={href({ tf: t })} scroll={false} className={pill(tf === t)}>
              {TF_LABEL[t]}
            </Link>
          ))}
        </div>
        <span className="text-[14px] text-muted sm:ml-auto">{summary}</span>
        <div role="group" aria-label="Status" className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => {
            const on = statuses.includes(s);
            const nextStatuses = on ? statuses.filter((x) => x !== s) : [...statuses, s];
            return (
              <Link
                key={s}
                href={href({ status: nextStatuses.length ? nextStatuses : [s] })}
                aria-pressed={on}
                scroll={false}
                className={`flex h-[34px] items-center gap-1.5 rounded-[9px] border px-3 text-[13px] font-semibold ${on ? "border-ink bg-active text-ink" : "border-edge-2 bg-card text-muted hover:text-ink"}`}
              >
                {cap(s)} <span className="text-[12px] text-dim">{counts[s]}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1fr)_320px]">
        {shown.length ? (
          <section aria-label={`${statuses.map(cap).join(", ")} goals`} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card">
            {shown.map((g, i) => (
              <GoalRow key={g.id} g={g} first={i === 0} />
            ))}
          </section>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-edge bg-card p-6">
            <Empty>No goals here yet.</Empty>
            <NewGoalButton />
          </div>
        )}

        {(completed.length > 0 || paused.length > 0) && (
          <aside aria-label="Completed and paused goals" className="flex flex-col gap-4">
            {completed.length > 0 && (
              <section aria-labelledby="goals-done" className="overflow-hidden rounded-xl border border-edge bg-card">
                <CardTitle id="goals-done" className="px-4 py-3">Completed</CardTitle>
                <ul>
                  {completed.slice(0, 3).map((g) => (
                    <li key={g.id} className="flex items-center gap-2.5 border-t border-rule px-4 py-2.5">
                      <DoneMark />
                      <Link href={`/goals/${g.id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-blue">{g.title}</Link>
                      <span className="shrink-0 text-[13px] text-dim">{g.statusDate}</span>
                    </li>
                  ))}
                </ul>
                {completed.length > 3 && (
                  <Link href={href({ status: [...statuses, "completed"] })} scroll={false} className="block border-t border-rule px-4 py-2.5 text-[13px] text-dim hover:text-blue">
                    +{completed.length - 3} more
                  </Link>
                )}
              </section>
            )}
            {paused.length > 0 && (
              <section aria-labelledby="goals-paused" className="flex flex-col gap-3 rounded-xl border border-edge bg-card px-4 pt-3 pb-3.5">
                <CardTitle id="goals-paused">Paused</CardTitle>
                {paused.map((g) => (
                  <div key={g.id} className="flex flex-col">
                    <div className="flex items-baseline justify-between gap-3 font-semibold">
                      <Link href={`/goals/${g.id}`} className="min-w-0 truncate hover:text-blue">{g.title}</Link>
                      <span className="shrink-0 text-dim">{g.pct}%</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-[13px] text-dim">
                      <span className="min-w-0 truncate">{TYPE_LABEL[g.type]} · {g.progress}</span>
                      <GoalStatusButton id={g.id} status="active" label="Resume" />
                    </div>
                  </div>
                ))}
              </section>
            )}
          </aside>
        )}
      </div>
    </Page>
  );
}
