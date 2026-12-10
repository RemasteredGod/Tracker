import { ProgressTabs } from "@/components/shell/nav";
import { Card, Page, PageTitle, TabLinks } from "@/components/ui";
import { initFormat } from "@/lib/format";
import { SetupNotice } from "@/components/setup-notice";
import { requireSession } from "@/lib/auth";
import { formatShortDate } from "@/lib/dates";
import { loadGrowth, RANGES, type RangeKey } from "@/lib/growth";
import { SetupError } from "@/lib/supabase";
import { JournalForm, ReviewForm } from "./growth-forms";

export const metadata = { title: "Review - Yearlong" };

export default async function GrowthPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await initFormat();
  await requireSession();
  const { range: r } = await searchParams;
  const range: RangeKey = r && r in RANGES ? (r as RangeKey) : "30d";

  let data: Awaited<ReturnType<typeof loadGrowth>>;
  try {
    data = await loadGrowth(range);
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }

  const max = Math.max(1, ...data.bars.map((b) => b.value));
  const peak = data.bars.reduce((best, b) => (b.value > best.value ? b : best), data.bars[0]);
  const diff = data.habits.pct - data.habits.prev;
  const W = 600;
  const H = 120;
  const pts = data.habitWeeks.map((w, i) => [data.habitWeeks.length > 1 ? (i / (data.habitWeeks.length - 1)) * W : W / 2, H - (w.pct / 100) * H] as const);

  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle sub={data.rangeLabel}>Review</PageTitle>
        <div className="flex items-center gap-2">
          <TabLinks label="Range" size="sm" items={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ label: k, href: k === "30d" ? "/growth" : `/growth?range=${k}`, active: k === range }))} />
          <a href="/api/export?format=json" className="hidden h-9 items-center gap-1.5 rounded-lg border border-edge bg-card px-3.5 font-medium hover:bg-raised sm:inline-flex">Export</a>
        </div>
      </header>

      <ProgressTabs />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="gap-1 p-5">
          <span className="font-mono text-[28px] font-medium tracking-[-0.02em]">{data.tasks.done}<span className="text-base text-dim">/{data.tasks.planned}</span></span>
          <span className="text-[13px]">Tasks done</span>
          <span className="text-xs text-dim">{data.tasks.planned ? `${Math.round((data.tasks.done / data.tasks.planned) * 100)}% of planned` : "nothing planned"} · {data.tasks.completed} completed in total</span>
        </Card>
        <Card className="gap-1 p-5">
          <span className="font-mono text-[28px] font-medium tracking-[-0.02em]">{data.habits.pct}%</span>
          <span className="text-[13px]">Habits kept</span>
          <span className={`text-xs ${diff >= 0 ? "text-done" : "text-warn-ink"}`}>
            {diff >= 0 ? "+" : ""}{diff} pts vs the {data.daysInRange} days before
            {data.habits.best && <span className="text-dim"> · best: {data.habits.best}</span>}
          </span>
        </Card>
        <Card className="gap-1 p-5">
          <span className="font-mono text-[28px] font-medium tracking-[-0.02em]">{data.goals.avg === null ? "—" : `+${data.goals.avg} pts`}</span>
          <span className="text-[13px]">Goal progress</span>
          <span className="text-xs text-dim">average across {data.goals.count} active goal{data.goals.count === 1 ? "" : "s"}</span>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1280px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card label="Tasks completed per day" className="gap-3 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Tasks completed per {data.barsWeekly ? "week" : "day"}</h2>
            {peak && peak.value > 0 && <span className="text-xs text-dim">peak {peak.value} · {data.barsWeekly ? peak.label : formatShortDate(peak.start)}</span>}
          </div>
          <figure role="img" aria-label={`Bar chart of tasks completed per ${data.barsWeekly ? "week" : "day"}, ${data.rangeLabel}; peak ${peak?.value ?? 0}`} className="m-0 flex flex-col gap-1.5">
            <div className="flex h-40 items-end gap-[2px] border-b border-edge-2">
              {data.bars.map((b) => (
                <div
                  key={b.start}
                  title={`${b.label}: ${b.value} done${b.planned ? ` · ${b.planned} planned` : ""}`}
                  className={`min-w-[2px] flex-1 rounded-t-sm ${b.value ? (b === peak ? "bg-done" : "bg-done-deep") : "bg-edge"}`}
                  style={{ height: b.value ? `${Math.max(4, (b.value / max) * 100)}%` : 3 }}
                />
              ))}
            </div>
            <div className="flex justify-between font-mono text-[10px] text-dim">
              <span>{data.bars[0]?.label}</span>
              <span>{data.bars[Math.floor(data.bars.length / 2)]?.label}</span>
              <span>{data.bars.at(-1)?.label}</span>
            </div>
          </figure>
        </Card>

        <Card label="Habit completion by week" className="gap-3 p-5">
          <h2 className="font-semibold">Habit completion by week</h2>
          {pts.length ? (
            <figure className="m-0 flex flex-col gap-1.5" role="img" aria-label={`Weekly habit completion, latest ${data.habitWeeks.at(-1)?.pct ?? 0}%`}>
              <svg viewBox={`-6 -6 ${W + 12} ${H + 12}`} className="h-40 w-full" preserveAspectRatio="none">
                {[0, 50, 100].map((p) => (
                  <line key={p} x1={0} x2={W} y1={H - (p / 100) * H} y2={H - (p / 100) * H} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />
                ))}
                <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--color-done)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </svg>
              <div className="flex justify-between font-mono text-[10px] text-dim">
                <span>{data.habitWeeks[0]?.label}</span>
                <span>this week · {data.habitWeeks.at(-1)?.pct}%</span>
              </div>
            </figure>
          ) : (
            <p className="text-[13px] text-dim">Add habits on the Habits page to see this.</p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1280px]:grid-cols-2">
        <Card label="Weekly review" className="gap-4 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Weekly review</h2>
            <span className="text-xs text-dim">{data.review.weekLabel} · auto summary</span>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {[
              ["Done vs planned", `${data.review.summary.done} / ${data.review.summary.planned}`],
              ["Best habit", data.review.summary.best],
              ["Missed most", data.review.summary.worst],
              ["Goal moved most", data.review.summary.goal],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 rounded-xl bg-raised p-3">
                <dt className="text-[11px] text-dim">{k}</dt>
                <dd className="truncate text-[13px]">{v}</dd>
              </div>
            ))}
          </dl>
          <ReviewForm initial={data.review.reflection} summary={data.review.summary} />
        </Card>

        <Card label="Journal" className="gap-4 p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Journal</h2>
            <span className="text-xs text-dim">{formatShortDate(data.today)}</span>
          </div>
          <JournalForm
            key={data.journal.today?.date ?? "new"}
            initial={{
              went_well: data.journal.today?.went_well ?? "",
              improve: data.journal.today?.improve ?? "",
              notes: data.journal.today?.notes ?? "",
            }}
            streak={data.journal.streak}
          />
          {data.journal.recent.length > 0 && (
            <details className="group border-t border-rule pt-3">
              <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">Recent entries</summary>
              <ul className="mt-2 flex flex-col gap-3">
                {data.journal.recent.map((j) => (
                  <li key={j.date} className="flex flex-col gap-0.5 text-[13px]">
                    <span className="font-mono text-[11px] text-dim">{formatShortDate(j.date)}</span>
                    {j.went_well && <span><span className="text-dim">Went well:</span> {j.went_well}</span>}
                    {j.improve && <span><span className="text-dim">To improve:</span> {j.improve}</span>}
                    {j.notes && <span><span className="text-dim">Lesson:</span> {j.notes}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      </div>
    </Page>
  );
}
