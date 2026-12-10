import Link from "next/link";
import { initFormat } from "@/lib/format";
import { Diamond } from "@/components/diamond";
import { IconFlame } from "@/components/icons";
import { ProgressTabs } from "@/components/shell/nav";
import { SetupNotice } from "@/components/setup-notice";
import { Card, Empty, Page, PageTitle } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { addDays, appTimeZone, dayOfMonth, formatShortDate, MONTHS_SHORT, startOfWeek, WEEKDAYS_SHORT, zoned, type ISODate } from "@/lib/dates";
import { buildHabitView, isScheduled } from "@/lib/habits";
import { SetupError, db, must } from "@/lib/supabase";
import type { HabitRow } from "@/lib/types";
import { HabitDayCell, HabitMenu, MetricRow, NewHabitButton, NewMetricForm } from "./tracker-client";

export const metadata = { title: "Habits - Yearlong" };

const HEAT = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];

function frequencyLabel(h: HabitRow): string {
  if (h.target_per_week) return `${h.target_per_week}× a week`;
  if (!h.days || h.days.length === 0 || h.days.length === 7) return "Daily";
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
    const sb = db();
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

  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle sub={`${formatShortDate(today)} · ${doneToday} of ${scheduledToday} done today`}>Tracker</PageTitle>
        <NewHabitButton />
      </header>

      <ProgressTabs />

      {/* Phone: today's check-ins */}
      <section aria-label="Today's habits" className="flex flex-col gap-2 sm:hidden">
        {views.map(({ row, view }) => (
          <div key={row.id} className="flex items-center gap-3 rounded-2xl bg-card p-3">
            {view.scheduledToday ? (
              <HabitDayCell habitId={row.id} date={today} done={view.todayDone} size="lg" label={row.name} />
            ) : (
              <span className="flex size-11 items-center justify-center text-faint">—</span>
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{row.name}</span>
              <span className="text-xs text-dim">{frequencyLabel(row)}{row.target_per_week ? ` · ${view.streakLabel.split("/")[0]} done` : ""}</span>
            </div>
            <div className="flex flex-col items-end text-xs">
              <span className={`flex items-center gap-1 font-mono ${view.todayDone && view.currentStreakDays ? "text-done" : "text-muted"}`}>
                {view.currentStreakDays > 0 && view.todayDone && <IconFlame size={11} />}
                {view.streakLabel}
              </span>
              <span className="text-dim">best {view.bestLabel}</span>
            </div>
            <HabitMenu habit={{ id: row.id, name: row.name, short_name: row.short_name, days: row.days, target_per_week: row.target_per_week }} />
          </div>
        ))}
        {!views.length && <Empty>No habits yet. Add your first one.</Empty>}
      </section>

      {/* Larger screens: week table */}
      <Card label="Habits this week" className="hidden overflow-x-auto px-5 py-4 sm:flex">
        {views.length ? (
          <div className="grid min-w-[720px] items-center gap-x-1 gap-y-0.5" style={{ gridTemplateColumns: "minmax(140px,1.4fr) minmax(90px,0.8fr) repeat(7, minmax(40px, 56px)) 64px 64px 40px" }}>
            <span className="pb-2 text-[11px] text-dim">Habit</span>
            <span className="pb-2 text-[11px] text-dim">Frequency</span>
            {weekDays.map((d, i) => (
              <span key={d} className={`pb-2 text-center font-mono text-[10px] ${d === today ? "text-ink" : "text-dim"}`}>
                {WEEKDAYS_SHORT[i]}{d === today ? ` ${dayOfMonth(d)}` : ""}
              </span>
            ))}
            <span className="pb-2 text-right text-[11px] text-dim">Streak</span>
            <span className="pb-2 text-right text-[11px] text-dim">Best</span>
            <span />
            {views.map(({ row, view }) => (
              <div key={row.id} className="contents">
                <span className="truncate py-1 font-medium">{row.name}</span>
                <span className="truncate text-xs text-dim">{frequencyLabel(row)}</span>
                {weekDays.map((d, i) => {
                  const cell = view.week[i];
                  if (cell === "off") return <span key={d} className="text-center text-[11px] text-faint">—</span>;
                  if (d > today) return <span key={d} className="flex justify-center"><Diamond size={26} dashed color="var(--color-ghost)" /></span>;
                  return <HabitDayCell key={d} habitId={row.id} date={d} done={cell === "done"} today={d === today} label={`${row.name} ${formatShortDate(d)}`} />;
                })}
                <span className={`flex items-center justify-end gap-1 font-mono text-xs ${view.todayDone && view.currentStreakDays ? "text-done" : "text-muted"}`}>
                  {view.todayDone && view.currentStreakDays > 0 && <IconFlame size={11} />}
                  {view.streakLabel}
                </span>
                <span className="text-right font-mono text-xs text-muted">{view.bestLabel}</span>
                <HabitMenu habit={{ id: row.id, name: row.name, short_name: row.short_name, days: row.days, target_per_week: row.target_per_week }} />
              </div>
            ))}
          </div>
        ) : (
          <Empty>No habits yet. Add your first one.</Empty>
        )}
      </Card>

      {habits.length > 0 && (
        <Card label="Year heatmap" className="gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">
              {selected ? selected.name : "All habits"} <span className="text-xs font-normal text-dim sm:hidden">· last 20 weeks</span>
              <span className="hidden text-xs font-normal text-dim sm:inline"> · past year</span>
            </h2>
            <div role="tablist" aria-label="Habit" className="flex max-w-full gap-1 overflow-x-auto">
              {[{ id: "", name: "All habits" }, ...habits.map((h) => ({ id: h.id, name: h.short_name || h.name }))].map((h) => {
                const active = (selected?.id ?? "") === h.id;
                return (
                  <Link
                    key={h.id || "all"}
                    role="tab"
                    aria-selected={active}
                    scroll={false}
                    href={h.id ? `/tracker?habit=${h.id}` : "/tracker"}
                    className={`h-8 shrink-0 rounded-md px-3 text-[13px] leading-8 ${active ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
                  >
                    {h.name}
                  </Link>
                );
              })}
            </div>
          </div>

          <figure role="img" aria-label="Daily habit completion; brighter squares mean more habits done that day" className="m-0 flex flex-col gap-1.5 overflow-hidden">
            <div className="flex gap-[3px] pl-7 font-mono text-[10px] text-dim">
              {weeks.map((w, i) => (
                <span key={w.start} className={`w-[11px] shrink-0 overflow-visible whitespace-nowrap ${i < weeks.length - 20 ? "hidden sm:block" : ""}`}>{monthLabels[i]}</span>
              ))}
            </div>
            <div className="flex gap-[3px]">
              <div className="flex w-6 shrink-0 flex-col gap-[3px] font-mono text-[9px] leading-[11px] text-dim">
                {["M", "", "W", "", "F", "", ""].map((l, i) => <span key={i} className="h-[11px]">{l}</span>)}
              </div>
              {weeks.map((w, i) => (
                <div key={w.start} className={`flex shrink-0 flex-col gap-[3px] ${i < weeks.length - 20 ? "hidden sm:flex" : ""}`}>
                  {w.days.map((d) => (
                    <span
                      key={d.iso}
                      title={d.label}
                      className={`size-[11px] rounded-[2px] ${d.level === null ? "" : HEAT[d.level]} ${d.iso === today ? "ring-1 ring-ink" : ""}`}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1 self-end text-[10px] text-dim">
              Less {HEAT.map((c) => <span key={c} className={`size-[11px] rounded-[2px] ${c}`} />)} More
            </div>
          </figure>

          <dl className="grid grid-cols-1 gap-3 border-t border-rule pt-4 sm:grid-cols-3">
            <div className="flex flex-col"><dt className="text-xs text-dim">Days with every habit done</dt><dd className="font-mono text-xl">{perfectDays}</dd></div>
            <div className="flex flex-col"><dt className="text-xs text-dim">Completion this year</dt><dd className="font-mono text-xl">{yearDue ? Math.round((yearDone / yearDue) * 100) : 0}%</dd></div>
            <div className="flex flex-col"><dt className="text-xs text-dim">Longest perfect run</dt><dd className="font-mono text-xl">{bestRun} day{bestRun === 1 ? "" : "s"}</dd></div>
          </dl>
        </Card>
      )}

      <Card label="Daily numbers" className="gap-3 px-5 py-4">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Daily numbers</h2>
          <span className="text-xs text-dim">today’s value · last 14 days</span>
        </div>
        {metricViews.map((m) => (
          <MetricRow key={m.id} metric={m} />
        ))}
        {!metricViews.length && <p className="text-[13px] text-dim">Track things like weight, sleep, water or mood.</p>}
        <NewMetricForm />
      </Card>
    </Page>
  );
}
