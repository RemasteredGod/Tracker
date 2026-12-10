import Link from "next/link";
import { initFormat } from "@/lib/format";
import { ProgressTabs } from "@/components/shell/nav";
import { SetupNotice } from "@/components/setup-notice";
import { Chip, Empty, Page, PageTitle, ProgressBar, TabLinks } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { loadGoalCards, type GoalCard } from "@/lib/goals-data";
import { SetupError } from "@/lib/supabase";
import { GoalStatusButton, NewGoalButton } from "./goal-forms";

export const metadata = { title: "Goals - Yearlong" };

const TIMEFRAMES = ["yearly", "quarterly", "monthly", "weekly"] as const;
const STATUSES = ["active", "paused", "completed", "dropped"] as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Card({ g }: { g: GoalCard }) {
  const inactive = g.status !== "active";
  return (
    <article className={`relative flex flex-col gap-3 rounded-2xl bg-card p-4 sm:p-5 ${inactive ? "opacity-80" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip>{cap(g.category)}</Chip>
        <Chip>{cap(g.timeframe)}</Chip>
        <Chip tone={g.status === "active" ? "accent" : g.status === "paused" ? "med" : g.status === "completed" ? "gcal" : "default"}>{cap(g.status)}</Chip>
      </div>
      <Link href={`/goals/${g.id}`} className="text-base font-semibold after:absolute after:inset-0 hover:text-accent-hover">
        {g.title}
      </Link>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-2xl font-medium tracking-[-0.02em]">{g.pct}%</span>
        <span className="truncate text-xs text-muted">{g.progress}</span>
      </div>
      <ProgressBar pct={g.pct} />
      <div className="flex items-center justify-between gap-2 text-xs text-dim">
        {g.status === "paused" ? (
          <>
            <span>paused {g.statusDate}</span>
            <span className="relative z-10"><GoalStatusButton id={g.id} status="active" label="Resume" /></span>
          </>
        ) : g.status === "completed" ? (
          <span>completed {g.statusDate}</span>
        ) : (
          <>
            <span>{g.target ? `by ${g.target}` : "No target date"}</span>
            {g.type === "tasks" ? (
              <span>auto from tasks</span>
            ) : (
              g.daysLeft !== null && <span className={g.daysLeft < 0 ? "text-warn" : ""}>{g.daysLeft < 0 ? `${-g.daysLeft} days over` : `${g.daysLeft} days left`}</span>
            )}
          </>
        )}
      </div>
    </article>
  );
}

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ tf?: string; status?: string }> }) {
  await initFormat();
  await requireSession();
  const params = await searchParams;
  const tf = TIMEFRAMES.includes(params.tf as (typeof TIMEFRAMES)[number]) ? params.tf! : "all";
  const statuses = (params.status ?? "active,paused").split(",").filter((s) => STATUSES.includes(s as (typeof STATUSES)[number]));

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
    if (s !== "active,paused") p.set("status", s);
    return `/goals${p.size ? `?${p}` : ""}`;
  };

  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Goals</PageTitle>
        <NewGoalButton />
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <TabLinks
          label="Timeframe"
          size="sm"
          items={["all", ...TIMEFRAMES].map((t) => ({ label: cap(t), href: href({ tf: t }), active: tf === t }))}
        />
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => {
            const on = statuses.includes(s);
            const nextStatuses = on ? statuses.filter((x) => x !== s) : [...statuses, s];
            return (
              <Link
                key={s}
                href={href({ status: nextStatuses.length ? nextStatuses : [s] })}
                aria-pressed={on}
                scroll={false}
                className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${on ? "border-accent bg-accent-soft text-ink" : "border-edge text-muted hover:text-ink"}`}
              >
                {cap(s)} <span className="font-mono text-[11px] text-dim">{counts[s]}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {shown.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[1440px]:grid-cols-3">
          {shown.map((g) => (
            <Card key={g.id} g={g} />
          ))}
          <NewGoalButton variant="card" />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <Empty>No goals here yet.</Empty>
          <NewGoalButton />
        </div>
      )}
    </Page>
  );
}
