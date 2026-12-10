import { ProgressTabs } from "@/components/shell/nav";
import { btn, CardTitle, Page, PageTitle, TabLinks } from "@/components/ui";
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
  const peakIndex = peak ? data.bars.indexOf(peak) : -1;
  const diff = data.habits.pct - data.habits.prev;
  const taskPct = data.tasks.planned ? Math.round((data.tasks.done / data.tasks.planned) * 100) : 0;
  const unitWord = data.barsWeekly ? "week" : "day";
  const peakWhen = peak ? (data.barsWeekly ? peak.label : formatShortDate(peak.start)) : "";
  const W = 600;
  const H = 120;
  const pts = data.habitWeeks.map((w, i) => [data.habitWeeks.length > 1 ? (i / (data.habitWeeks.length - 1)) * W : W / 2, H - (w.pct / 100) * H] as const);
  const s = data.review.summary;

  return (
    <Page>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle sub={data.rangeLabel}>Review</PageTitle>
        <div className="flex items-center gap-2">
          <TabLinks label="Range" size="sm" items={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ label: k, href: k === "30d" ? "/growth" : `/growth?range=${k}`, active: k === range }))} />
          <a href="/api/export?format=json" className={`${btn.secondary} hidden sm:inline-flex`}>Export</a>
        </div>
      </header>

      <ProgressTabs />

      <div className="grid grid-cols-1 items-start gap-6 min-[1280px]:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat
              title="Tasks done"
              value={String(data.tasks.done)}
              suffix={`of ${data.tasks.planned} planned`}
              pct={taskPct}
              barClass="bg-solid"
              note={`${data.tasks.planned ? `${taskPct}% of planned` : "nothing planned"} · ${data.tasks.completed} completed in total`}
            />
            <Stat
              title="Habits kept"
              value={`${data.habits.pct}%`}
              suffix="of check-ins"
              pct={data.habits.pct}
              barClass="bg-accent"
              note={
                <>
                  <span className={diff >= 0 ? "font-semibold text-ink" : "font-semibold text-accent-hover"}>{diff >= 0 ? "+" : "−"}{Math.abs(diff)} pts</span> vs the {data.daysInRange} days before
                  {data.habits.best && <> · best: {data.habits.best}</>}
                </>
              }
            />
            <Stat
              title="Goal progress"
              value={data.goals.avg === null ? "—" : `+${data.goals.avg}`}
              suffix={data.goals.avg === null ? "" : "pts"}
              pct={data.goals.avg ?? 0}
              barClass="bg-done"
              note={`average across ${data.goals.count} active goal${data.goals.count === 1 ? "" : "s"}`}
            />
          </div>

          <section aria-labelledby="review-bars" className="flex min-w-0 flex-col rounded-xl border border-edge bg-card px-5 pt-4 pb-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <CardTitle id="review-bars">Tasks done per {unitWord}</CardTitle>
              <span className="text-[13px] text-dim">Hover a bar for the {unitWord}</span>
            </div>
            <figure className="relative m-0 mt-11">
              {peak && peak.value > 0 && <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t-[1.5px] border-dashed border-accent" />}
              <div
                role="img"
                aria-label={`Bar chart of tasks done per ${unitWord}, ${data.rangeLabel}${peak && peak.value > 0 ? `; highest is ${peak.value} on ${peakWhen}` : ""}`}
                className="flex h-40 items-end gap-[2px] sm:h-[220px] sm:gap-[5px]"
              >
                {data.bars.map((b, i) => {
                  const isPeak = i === peakIndex && b.value > 0;
                  const isNow = i === data.bars.length - 1;
                  return (
                    <div
                      key={b.start}
                      title={`${b.label}: ${b.value} done${b.planned ? ` · ${b.planned} planned` : ""}`}
                      className={`relative min-w-[2px] flex-1 rounded-t-[4px] ${!b.value ? "bg-edge" : isPeak ? "bg-accent" : isNow ? "bg-faint" : "bg-solid"}`}
                      style={{ height: b.value ? `${Math.max(2, (b.value / max) * 100)}%` : 3 }}
                    >
                      {isPeak && (
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-[calc(100%+10px)] rounded-[7px] bg-solid px-2.5 py-1 text-[13px] font-bold whitespace-nowrap text-solid-ink ${
                            i < 3 ? "left-0" : i > data.bars.length - 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                          }`}
                        >
                          {peakWhen} · {b.value} done
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-[12.5px] text-dim">
                <span>{data.bars[0]?.label}</span>
                <span>{data.bars[Math.floor(data.bars.length / 2)]?.label}</span>
                <span>{data.bars.at(-1)?.label}</span>
              </div>
            </figure>
          </section>

          <section aria-labelledby="review-habits" className="flex min-w-0 flex-col gap-3 rounded-xl border border-edge bg-card px-5 pt-4 pb-3.5">
            <CardTitle id="review-habits">Habit completion by week</CardTitle>
            {pts.length ? (
              <figure className="m-0 flex flex-col gap-1.5" role="img" aria-label={`Weekly habit completion, latest ${data.habitWeeks.at(-1)?.pct ?? 0}%`}>
                <svg viewBox={`-6 -6 ${W + 12} ${H + 12}`} className="h-40 w-full" preserveAspectRatio="none">
                  {[0, 50, 100].map((p) => (
                    <line key={p} x1={0} x2={W} y1={H - (p / 100) * H} y2={H - (p / 100) * H} stroke="var(--color-rule)" vectorEffect="non-scaling-stroke" />
                  ))}
                  <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </svg>
                <div className="flex justify-between text-[12.5px] text-dim">
                  <span>{data.habitWeeks[0]?.label}</span>
                  <span>this week · <b className="text-ink">{data.habitWeeks.at(-1)?.pct}%</b></span>
                </div>
              </figure>
            ) : (
              <p className="m-0 text-[13px] text-dim">Add habits on the Habits page to see this.</p>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section aria-labelledby="review-week" className="flex flex-col gap-3.5 rounded-xl border border-edge bg-card px-5 pt-4 pb-[18px]">
            <div>
              <CardTitle id="review-week">Weekly review</CardTitle>
              <div className="text-[13px] text-dim">{data.review.weekLabel} · auto summary</div>
            </div>
            <dl className="m-0 flex flex-col">
              <div className="flex items-baseline justify-between gap-3 border-b border-rule pb-3">
                <dt className="text-muted">Done vs planned</dt>
                <dd className="font-cond m-0 text-[26px] leading-none">{s.done} / {s.planned}</dd>
              </div>
              <SummaryRow label="Best habit" value={s.best} />
              <SummaryRow label="Missed most" value={s.worst} tone="text-accent-hover" />
              <SummaryRow label="Goal moved most" value={s.goal} tone="text-blue" last />
            </dl>
            <ReviewForm initial={data.review.reflection} summary={data.review.summary} />
          </section>

          <section aria-labelledby="review-journal" className="flex flex-col gap-3.5 rounded-xl border border-edge bg-card px-5 pt-4 pb-[18px]">
            <div className="flex items-baseline justify-between gap-3">
              <CardTitle id="review-journal">Journal</CardTitle>
              <span className="text-[13px] text-dim">{formatShortDate(data.today)}</span>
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
                <summary className="cursor-pointer text-[13px] font-semibold text-muted hover:text-ink">Recent entries</summary>
                <ul className="mt-2 flex flex-col gap-3">
                  {data.journal.recent.map((j) => (
                    <li key={j.date} className="flex flex-col gap-0.5 text-[13px]">
                      <span className="text-[12px] font-semibold text-dim">{formatShortDate(j.date)}</span>
                      {j.went_well && <span><span className="text-dim">Went well:</span> {j.went_well}</span>}
                      {j.improve && <span><span className="text-dim">To improve:</span> {j.improve}</span>}
                      {j.notes && <span><span className="text-dim">Lesson:</span> {j.notes}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>
      </div>
    </Page>
  );
}

/** Stat card: small label, big condensed number, thin bar. */
function Stat({ title, value, suffix, pct, barClass, note }: { title: string; value: string; suffix: string; pct: number; barClass: string; note: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-edge bg-card px-5 py-4">
      <h2 className="m-0 text-[14px] font-semibold text-muted">{title}</h2>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
        <span className="font-cond text-[44px] leading-none sm:text-[52px]">{value}</span>
        {suffix && <span className="text-muted">{suffix}</span>}
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-[3px] bg-active" aria-hidden="true">
        <div className={`h-full rounded-[3px] ${barClass}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
      <p className="m-0 mt-2 text-[12.5px] text-dim">{note}</p>
    </section>
  );
}

/** "Name · 5/5" from the review summary, split into name and count. */
function SummaryRow({ label, value, tone = "text-ink", last = false }: { label: string; value: string; tone?: string; last?: boolean }) {
  const i = value.lastIndexOf(" · ");
  const name = i < 0 ? value : value.slice(0, i);
  const count = i < 0 ? "" : value.slice(i + 3).replace("/", " / ");
  return (
    <div className={`flex flex-col pt-3 ${last ? "" : "border-b border-rule pb-3"}`}>
      <dt className="text-[13px] text-dim">{label}</dt>
      <dd className="m-0 flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate font-semibold">{name}</span>
        {count && <b className={`shrink-0 ${tone}`}>{count}</b>}
      </dd>
    </div>
  );
}
