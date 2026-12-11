import Link from "next/link";
import { Fragment } from "react";
import { initFormat } from "@/lib/format";
import { Diamond } from "@/components/diamond";
import { ProgressTabs } from "@/components/shell/nav";
import { SetupNotice } from "@/components/setup-notice";
import { CardTitle, Empty, Page, PageTitle } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { addDays, appTimeZone, dayOfMonth, formatShortDate, MONTHS_SHORT, startOfWeek, WEEKDAYS_SHORT, zoned, type ISODate } from "@/lib/dates";
import { buildHabitView, isScheduled } from "@/lib/habits";
import { SetupError, must } from "@/lib/supabase";
import { udb } from "@/lib/tenant";
import type { HabitRow } from "@/lib/types";
import { HabitDayCell, HabitMenu, MetricRow, NewHabitButton, NewMetricForm } from "./tracker-client";

export const metadata = { title: "Habits - Yearlong" };

const HEAT = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];
/** Weeks shown in the heatmap (stats below still cover the past year). */
const HEAT_WEEKS = 20;

function frequencyLabel(h: HabitRow): string {
  if (h.target_per_week) return `${h.target_per_week}× a week`;
  if (!h.days || h.days.length === 0 || h.days.length === 7) return "Every day";
  const d = [...h.days].sort();
  if (d.join() === "0,1,2,3,4") return "Weekdays";
  if (d.join() === "5,6") return "Weekends";
  return d.map((i) => WEEKDAYS_SHORT[i]).join(", ");
}

export default async function TrackerPage({ searchParams }: { searchParams: Promise<{ habit?: string }> }) {
  await initFormat();
  await requireSession();
  const params = await searchParams;
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;
  const weekStart = startOfWeek(today);
  const heatStart = addDays(startOfWeek(today), -52 * 7);

  let habits: HabitRow[], logs: { habit_id: string; date: string }[], metrics: { id: string; name: string; unit: string | null }[], metricLogs: { metric_id: string; date: string; value: number }[];
  try {
    const sb = udb();
    [habits, logs, metrics, metricLogs] = await Promise.all([
      sb.from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).order("sort_order").order("created_at").then(must<HabitRow[]>),
      sb.from("habit_logs").select("habit_id,date").gte("date", addDays(heatStart, -400)).limit(50_000).then(must<{ habit_id: string; date: string }[]>),
      sb.from("metrics").select("id,name,unit").eq("archived", false).order("sort_order").order("created_at").then(must<{ id: string; name: string; unit: string | null }[]>),
      sb.from("metric_logs").select("metric_id,date,value").gte("date", addDays(today, -29)).then(must<{ metric_id: string; date: string; value: number }[]>),
    ]);
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }

  const logSets = new Map<string, Set<ISODate>>();
  for (const l of logs) {
    if (!logSets.has(l.habit_id)) logSets.set(l.habit_id, new Set());
    logSets.get(l.habit_id)!.add(l.date);
  }
  const views = habits.map((h) => ({ row: h, view: buildHabitView(h, logSets.get(h.id) ?? new Set(), today) }));
  const doneToday = views.filter((v) => v.view.scheduledToday && v.view.todayDone).length;
  const scheduledToday = views.filter((v) => v.view.scheduledToday).length;
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // ── Heatmap ───────────────────────────────────────────────────────
  const selected = habits.find((h) => h.id === params.habit) ?? null;
  const pool = selected ? [selected] : habits;
  const startOf = (h: HabitRow) => {
    let s = h.created_at.slice(0, 10);
    for (const d of logSets.get(h.id) ?? []) if (d < s) s = d;
    return s;
  };
  const starts = new Map(pool.map((h) => [h.id, startOf(h)]));
  const dayStats = (d: ISODate) => {
    let due = 0;
    let done = 0;
    for (const h of pool) {
      if (d < starts.get(h.id)!) continue;
      const logged = logSets.get(h.id)?.has(d) ?? false;
      if (h.target_per_week) {
        if (logged) { due++; done++; }
        continue;
      }
      if (!isScheduled(h, d)) continue;
      due++;
      if (logged) done++;
    }
    return { due, done };
  };

  const weeks: { start: ISODate; days: { iso: ISODate; level: number | null; label: string }[] }[] = [];
  let perfectDays = 0, run = 0, bestRun = 0, yearDue = 0, yearDone = 0;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  for (let w = heatStart; w <= today; w = addDays(w, 7)) {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const iso = addDays(w, i);
      if (iso > today) { days.push({ iso, level: null, label: "" }); continue; }
      const { due, done } = dayStats(iso);
      const ratio = due ? done / due : 0;
      const level = due === 0 ? 0 : done === 0 ? 0 : ratio < 0.34 ? 1 : ratio < 0.67 ? 2 : ratio < 1 ? 3 : 4;
      days.push({ iso, level, label: `${formatShortDate(iso)}: ${done} of ${due} done` });
      if (iso >= addDays(today, -364)) {
        const nonWeeklyDue = pool.some((h) => !h.target_per_week && iso >= starts.get(h.id)! && isScheduled(h, iso));
        if (due && done === due && nonWeeklyDue) { perfectDays++; bestRun = Math.max(bestRun, ++run); }
        else if (iso !== today) run = 0;
      }
      if (iso >= yearStart) { yearDue += due; yearDone += done; }
    }
    weeks.push({ start: w, days });
  }
  const monthLabels = weeks.map((w, i) => {
    const m = Number(w.start.slice(5, 7));
    const prev = i ? Number(weeks[i - 1].start.slice(5, 7)) : -1;
    return m !== prev ? MONTHS_SHORT[m - 1] : "";
  });

  // ── Metrics ───────────────────────────────────────────────────────
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const metricViews = metrics.map((m) => {
    const vals = new Map(metricLogs.filter((l) => l.metric_id === m.id).map((l) => [l.date, Number(l.value)]));
    return { ...m, today: vals.get(today) ?? null, series: last14.map((d) => vals.get(d) ?? null) };
  });

  // Completion share for the heatmap header (same pool as the heatmap).
  const rangePct = (from: ISODate) => {
    let due = 0, done = 0;
    for (let d = from; d <= today; d = addDays(d, 1)) {
      const s = dayStats(d);
      due += s.due;
      done += s.done;
    }
    return due ? Math.round((done / due) * 100) : 0;
  };
  const weekPct = rangePct(weekStart);
  const monthPct = rangePct(`${today.slice(0, 7)}-01`);
  const shownWeeks = weeks.slice(-HEAT_WEEKS);
  const shownMonths = monthLabels.slice(-HEAT_WEEKS);

  const rows = (variant: "h" | "v" | "phone") => (
    <section aria-label="Today's habits" className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card">
      {views.map(({ row, view }, i) => {
        const weekly = !!row.target_per_week;
        const streak = weekly ? view.streakLabel : String(view.currentStreakDays);
        const unit = weekly ? "this week" : view.currentStreakDays === 1 ? "day" : "days";
        const best = `best ${weekly ? view.bestLabel : parseInt(view.bestLabel, 10) || 0}`;
        const hot = view.todayDone && (weekly || view.currentStreakDays > 0);
        return (
          <div
            key={row.id}
            className={`flex items-center ${variant === "phone" ? "gap-3 px-3 py-2" : variant === "v" ? "gap-4 py-2.5 pr-3 pl-4" : "gap-4 py-2 pr-3 pl-4"} ${i ? "border-t border-rule" : ""}`}
          >
            {view.scheduledToday ? (
              <HabitDayCell habitId={row.id} date={today} done={view.todayDone} size={variant === "v" ? "xl" : "lg"} label={row.name} />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center text-faint" title="Not scheduled today">—</span>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[16px] font-semibold">{row.name}</span>
              <span className="truncate text-[13px] text-dim">{frequencyLabel(row)}</span>
            </div>
            <div className={`flex flex-col items-end text-right ${variant === "h" ? "w-[120px]" : ""}`}>
              <span className={`font-cond leading-none ${variant === "v" ? "text-[26px]" : "text-[24px]"} ${hot ? "text-accent-hover" : "text-ink"}`}>{streak}</span>
              <span className="text-[12.5px] whitespace-nowrap text-dim">{variant === "h" ? unit : `${unit} · ${best}`}</span>
            </div>
            {variant === "h" && <span className="w-[70px] text-right text-[13px] text-dim">{best}</span>}
            <HabitMenu habit={{ id: row.id, name: row.name, short_name: row.short_name, days: row.days, target_per_week: row.target_per_week }} />
          </div>
        );
      })}
      {!views.length && <Empty>No habits yet. Add your first one.</Empty>}
    </section>
  );

  return (
    <Page>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <PageTitle sub={`${formatShortDate(today)} · ${doneToday} of ${scheduledToday} done`}>Habits</PageTitle>
        <NewHabitButton />
      </header>

      <ProgressTabs />

      <div className="lay-phone">{rows("phone")}</div>
      <div className="lay-tablet">{rows("h")}</div>
      <div className="lay-wide">{rows("h")}</div>
      <div className="lay-vertical">{rows("v")}</div>

      {habits.length > 0 && (
        <section aria-labelledby="habit-heat" className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-edge bg-card px-4 pt-4 pb-[18px] sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <CardTitle id="habit-heat">{selected ? selected.name : "All habits"} · last {HEAT_WEEKS} weeks</CardTitle>
            <span className="text-[14px] text-muted">
              <b className="text-ink">{weekPct}%</b> this week · <b className="text-ink">{monthPct}%</b> this month
            </span>
          </div>

          {habits.length > 1 && (
            <div role="tablist" aria-label="Habit" className="flex max-w-full gap-1.5 overflow-x-auto">
              {[{ id: "", name: "All habits" }, ...habits.map((h) => ({ id: h.id, name: h.short_name || h.name }))].map((h) => {
                const active = (selected?.id ?? "") === h.id;
                return (
                  <Link
                    key={h.id || "all"}
                    role="tab"
                    aria-selected={active}
                    scroll={false}
                    href={h.id ? `/tracker?habit=${h.id}` : "/tracker"}
                    className={`flex h-8 shrink-0 items-center rounded-full px-3 text-[13px] ${active ? "bg-solid font-bold text-solid-ink" : "border border-edge-2 font-semibold text-ink hover:bg-raised"}`}
                  >
                    {h.name}
                  </Link>
                );
              })}
            </div>
          )}

          <figure
            role="img"
            aria-label={`Habit completion heatmap for the last ${HEAT_WEEKS} weeks; darker squares mean more habits done that day`}
            className="m-0 grid w-full max-w-[640px] gap-[3px] sm:gap-[5px]"
            style={{ gridTemplateColumns: `16px repeat(${HEAT_WEEKS}, minmax(0, 26px))`, gridTemplateRows: "18px repeat(7, auto)", gridAutoFlow: "column" }}
          >
            <span />
            {["M", "", "W", "", "F", "", ""].map((l, i) => (
              <span key={i} className="flex items-center text-[12px] text-dim">{l}</span>
            ))}
            {shownWeeks.map((w, i) => (
              <Fragment key={w.start}>
                <span className="overflow-visible text-[12px] font-semibold whitespace-nowrap text-muted">{shownMonths[i]}</span>
                {w.days.map((d) => (
                  <span
                    key={d.iso}
                    title={d.label || undefined}
                    className={`aspect-square rounded-[3px] sm:rounded-[5px] ${d.level === null ? "ring-1 ring-edge ring-inset" : HEAT[d.level]} ${d.iso === today ? "ring-2 ring-ink" : ""}`}
                  />
                ))}
              </Fragment>
            ))}
          </figure>

          <div className="flex items-center gap-1.5 text-[12.5px] text-dim" aria-hidden="true">
            Less {HEAT.map((c) => <span key={c} className={`size-3.5 rounded-[4px] ${c}`} />)} More
          </div>

          <dl className="m-0 grid grid-cols-1 gap-3 border-t border-rule pt-3.5 sm:grid-cols-3">
            <div className="flex flex-col"><dt className="text-[13px] text-dim">Days with every habit done</dt><dd className="font-cond m-0 text-[26px] leading-tight">{perfectDays}</dd></div>
            <div className="flex flex-col"><dt className="text-[13px] text-dim">Completion this year</dt><dd className="font-cond m-0 text-[26px] leading-tight">{yearDue ? Math.round((yearDone / yearDue) * 100) : 0}%</dd></div>
            <div className="flex flex-col"><dt className="text-[13px] text-dim">Longest perfect run</dt><dd className="font-cond m-0 text-[26px] leading-tight text-accent-hover">{bestRun} day{bestRun === 1 ? "" : "s"}</dd></div>
          </dl>
        </section>
      )}

      {/* Back-fill this week (tablet and up; phones check in for today above). */}
      {views.length > 0 && (
        <section aria-labelledby="habit-week" className="hidden min-w-0 flex-col overflow-x-auto rounded-xl border border-edge bg-card px-5 pt-3 pb-2 sm:flex">
          <CardTitle id="habit-week" className="pb-2">This week</CardTitle>
          <div className="grid min-w-[560px] items-center" style={{ gridTemplateColumns: "minmax(140px,1fr) repeat(7, minmax(40px, 56px))" }}>
            <span className="pb-1.5 text-[12.5px] text-dim">Habit</span>
            {weekDays.map((d, i) => (
              <span key={d} className={`pb-1.5 text-center text-[12.5px] ${d === today ? "font-bold text-accent" : "text-dim"}`}>
                {WEEKDAYS_SHORT[i]}{d === today ? ` ${dayOfMonth(d)}` : ""}
              </span>
            ))}
            {views.map(({ row, view }) => (
              <div key={row.id} className="contents">
                <span className="truncate border-t border-rule py-1 font-semibold">{row.name}</span>
                {weekDays.map((d, i) => {
                  const cell = view.week[i];
                  return (
                    <span key={d} className="flex justify-center border-t border-rule">
                      {cell === "off" ? (
                        <span className="flex h-10 items-center text-[12px] text-faint">—</span>
                      ) : d > today ? (
                        <span className="flex h-10 items-center"><Diamond size={24} round dashed /></span>
                      ) : (
                        <HabitDayCell habitId={row.id} date={d} done={cell === "done"} today={d === today} label={`${row.name} ${formatShortDate(d)}`} />
                      )}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="habit-numbers" className="flex min-w-0 flex-col gap-1 rounded-xl border border-edge bg-card px-5 pt-3 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1">
          <CardTitle id="habit-numbers">Daily numbers</CardTitle>
          <span className="text-[13px] text-dim">today’s value · last 14 days</span>
        </div>
        {metricViews.map((m) => (
          <MetricRow key={m.id} metric={m} />
        ))}
        {!metricViews.length && <p className="m-0 text-[13px] text-dim">Track things like weight, sleep, water or mood.</p>}
        <NewMetricForm />
      </section>
    </Page>
  );
}
