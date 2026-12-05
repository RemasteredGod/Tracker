import type { Metadata } from "next";
import Link from "next/link";
import { IconCheck, IconClock, IconLock } from "@/components/icons";
import { btn } from "@/components/ui";
import { initFormat } from "@/lib/format";
import { loadPublicToday, type PublicToday } from "@/lib/public-today";

/*
 * Public, read-only view of today's tasks. Signed-out visitors to "/" are
 * rewritten here by proxy.ts; it is also reachable directly at /today.
 */

export const metadata: Metadata = { title: "Today · Tracker" };

const PRIORITY_DOT = { high: "bg-warn", med: "bg-med", low: "bg-ghost" } as const;

function Stat({ label, value, tone }: { label: string; value: number; tone: "ink" | "accent" | "warn" }) {
  const color = { ink: "text-ink", accent: "text-accent", warn: "text-warn-ink" }[tone];
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-edge bg-card px-4 py-3.5">
      <span className="text-xs text-dim">{label}</span>
      <span className={`text-2xl font-semibold tabular-nums tracking-[-0.02em] ${color}`}>{value}</span>
    </div>
  );
}

function Content({ data }: { data: PublicToday }) {
  const total = data.tasks.length;
  const pct = total ? Math.round((data.done / total) * 100) : 0;

  return (
    <>
      <div className="grid grid-cols-3 gap-2.5">
        <Stat label="Today" value={total} tone="ink" />
        <Stat label="Done" value={data.done} tone="accent" />
        <Stat label="Pending" value={data.pending} tone="warn" />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between text-xs text-dim">
          <span>{total ? `${data.done} of ${total} done` : "Nothing scheduled"}</span>
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-edge" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Done today">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        {data.overdue > 0 && (
          <p className="text-xs text-warn-ink">
            Plus {data.overdue} overdue from earlier {data.overdue === 1 ? "day" : "days"}
          </p>
        )}
      </div>

      <section aria-label="Today's tasks" className="overflow-hidden rounded-xl border border-edge bg-card">
        {total === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-dim">No tasks for today.</p>
        ) : (
          <ul className="divide-y divide-rule">
            {data.tasks.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center gap-3 px-4 py-2.5">
                <span
                  aria-label={t.done ? "Done" : "Pending"}
                  className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border ${t.done ? "border-accent bg-accent text-accent-ink" : "border-ghost-2"}`}
                >
                  {t.done && <IconCheck size={12} />}
                </span>
                <span className={`min-w-0 flex-1 break-words ${t.done ? "text-dim line-through" : "text-ink"}`}>{t.title}</span>
                {t.time && (
                  <span className="flex shrink-0 items-center gap-1 font-mono text-xs text-dim tabular-nums">
                    <IconClock size={12} />
                    {t.time}
                  </span>
                )}
                {!t.done && <span aria-label={`${t.priority} priority`} className={`size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default async function PublicTodayPage() {
  await initFormat();

  let data: PublicToday | null = null;
  try {
    data = await loadPublicToday();
  } catch {
    // Don't show setup or database details to visitors.
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col gap-6 px-5 pt-10 pb-12 text-sm sm:pt-16">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-ink">
            <IconCheck size={20} />
          </div>
          <div className="flex min-w-0 flex-col">
            <h1 className="text-xl font-semibold tracking-[-0.02em]">
              {data?.name ? `${data.name}'s day` : "Today"}
            </h1>
            {data && <p className="text-[13px] text-muted">{data.dateLabel}</p>}
          </div>
        </div>
        <Link href="/login" className={btn.secondary}>
          <IconLock size={14} />
          Sign in
        </Link>
      </header>

      {data ? <Content data={data} /> : <p className="py-10 text-center text-dim">Today&apos;s tasks aren&apos;t available right now.</p>}

      <p className="mt-auto pt-4 text-center text-xs text-faint">Read-only view · updates when tasks are checked off</p>
    </div>
  );
}
