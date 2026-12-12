import Link from "next/link";
import { cookies } from "next/headers";
import { initFormat } from "@/lib/format";
import { logout } from "@/app/actions";
import { IconLogout } from "@/components/icons";
import { ReplayIntro } from "@/components/onboarding";
import { btn, Page, PageTitle } from "@/components/ui";
import { displayName, requireSession } from "@/lib/auth";
import { getCalendarEvents } from "@/lib/calendar";
import { appTimeZone, zoned } from "@/lib/dates";
import { EXPORT_TABLES } from "@/lib/export";
import { SESSION_COOKIE } from "@/lib/session";
import { must } from "@/lib/supabase";
import { udb } from "@/lib/tenant";
import { decodeJwt } from "jose";
import { listSubscriptions, vapidPublicKey } from "@/lib/push";
import { AiConnections } from "./ai-connections";
import { CalendarsSection } from "./calendars";
import { InstallApp, NotificationsPanel } from "./notifications";
import { ACCOUNT_COOKIE_NAME as ACCOUNT_COOKIE } from "@/lib/session";
import { TimeZonePicker } from "./timezone-picker";
import { CalendarRefresh, ClockPicker, DateOrderPicker, LayoutPicker, TagChip, ThemePicker } from "./settings-client";

export const metadata = { title: "Settings - Yearlong" };

const DEFAULT_CATEGORIES = ["health", "career", "finance", "learning", "personal"];

const TABLE_LABELS: Record<(typeof EXPORT_TABLES)[number], string> = {
  tasks: "Tasks",
  goals: "Goals",
  goal_milestones: "Goal milestones",
  goal_updates: "Goal updates",
  habits: "Habits",
  habit_logs: "Habit logs",
  metrics: "Numbers",
  metric_logs: "Number logs",
  journal_entries: "Journal",
  weekly_reviews: "Weekly reviews",
};

const card = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card";

/** A white card with a semi-condensed heading; the rows inside are split by hairlines. */
function Section({ title, id, children }: { title: string; id: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={card}>
      <h2 id={id} className="font-semicond m-0 px-5 pt-3.5 pb-1 text-[15px]">{title}</h2>
      {children}
    </section>
  );
}

function Row({ title, hint, children }: { title: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-rule px-5 py-3 first-of-type:border-t-0 last:pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        {hint && <span className="text-[13px] text-dim">{hint}</span>}
      </div>
      {children && <div className="min-w-0 shrink-0">{children}</div>}
    </div>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ calendar?: string }> }) {
  const { calendar: calendarFlash } = await searchParams;
  const fmt = await initFormat();
  const user = await requireSession();
  const store = await cookies();
  const layout = store.get("layout")?.value;
  const mode = layout === "vertical" || layout === "horizontal" ? layout : "auto";
  const themeCookie = store.get("theme")?.value;
  const theme = themeCookie === "dark" || themeCookie === "system" ? themeCookie : "light";
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;

  let tags: { tag: string; count: number }[] = [];
  let categories: { name: string; count: number }[] = DEFAULT_CATEGORIES.map((name) => ({ name, count: 0 }));
  try {
    const rows = must<{ tags: string[] }[]>(await udb().from("tasks").select("tags").limit(20_000));
    const counts = new Map<string, number>();
    for (const r of rows) for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    tags = [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
    const goalCats = must<{ category: string }[]>(await udb().from("goals").select("category"));
    const perCategory = new Map<string, number>(DEFAULT_CATEGORIES.map((c) => [c, 0]));
    for (const g of goalCats) perCategory.set(g.category, (perCategory.get(g.category) ?? 0) + 1);
    categories = [...perCategory.entries()].map(([name, count]) => ({ name, count }));
  } catch {
    // Database not set up yet: show the rest of the settings anyway.
  }

  let devices: { id: string; label: string | null; created_at: string }[] = [];
  try {
    devices = (await listSubscriptions()).map((d) => ({ id: d.id, label: d.label, created_at: d.created_at }));
  } catch {}
  const weakPassword = user.isOwner && (process.env.APP_PASSWORD ?? "").length < 12;
  const cronReady = Boolean(process.env.CRON_SECRET?.trim());
  const digest = process.env.REMINDER_DIGEST_HOUR?.trim() || "8";

  const { status } = await getCalendarEvents(today, today, tz, { connected: false });
  let sessionUntil: string | null = null;
  try {
    const exp = decodeJwt(store.get(user.isOwner ? SESSION_COOKIE : ACCOUNT_COOKIE)?.value ?? "").exp;
    if (exp) sessionUntil = zoned(new Date(exp * 1000), tz).iso;
  } catch {}

  return (
    <Page>
      <PageTitle sub={user.isOwner ? `Signed in as ${displayName()} · owner` : `Signed in as ${user.email}`}>Settings</PageTitle>

      <div className="grid grid-cols-1 items-start gap-6 min-[1100px]:grid-cols-[minmax(0,720px)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Section title="Appearance" id="set-appearance">
            <Row title="Theme">
              <ThemePicker current={theme} />
            </Row>
            <Row title="Layout" hint="Auto picks the sidebar or the icon rail from the window shape. Saved on this device only.">
              <LayoutPicker current={mode} />
            </Row>
            <Row title="Install" hint="Open Yearlong from your home screen or taskbar. Pages you've opened work offline.">
              <InstallApp />
            </Row>
          </Section>

          <Section title="Calendar and time" id="set-time">
            <Row title="Date order" hint="How dates are shown, and how 12/1 is read in quick add">
              <DateOrderPicker order={fmt.order} clock={fmt.clock} />
            </Row>
            <Row title="Time format">
              <ClockPicker order={fmt.order} clock={fmt.clock} />
            </Row>
            <Row title="Week starts on">
              <span className="text-muted">
                Monday <span className="text-dim">· fixed on the web</span>
              </span>
            </Row>
            <Row title="Timezone" hint={user.isOwner ? undefined : "Today, overdue and reminders follow this clock"}>
              {user.isOwner ? (
                <span className="text-muted">
                  {tz}{" "}
                  <span className="text-dim">
                    · set with <span className="font-mono">APP_TIMEZONE</span>
                  </span>
                </span>
              ) : (
                <TimeZonePicker current={tz} zones={Intl.supportedValuesOf("timeZone")} />
              )}
            </Row>
          </Section>

          {(status.configured || status.error) && (
            <Section title="Google Calendar" id="set-gcal">
              <Row
                title={status.error ? "Can't reach Google Calendar" : `Read-only · synced ${status.syncedMinutesAgo ? `${status.syncedMinutesAgo} min ago` : "just now"}`}
                hint={status.error ?? "From your secret iCal address · cached 10 min"}
              >
                {status.configured && <CalendarRefresh />}
              </Row>
            </Section>
          )}

          <CalendarsSection userId={user.userId} flash={calendarFlash} />

          <Section title="Notifications" id="set-notify">
            <Row
              title="Reminders"
              hint={
                <>
                  Reminders for tasks with a time (set &ldquo;Remind me&rdquo; on a task) and a morning summary
                  {digest === "off" ? " (off)" : ` at ${digest.padStart(2, "0")}:00`}.
                  {user.isOwner && !cronReady && " Reminders also need CRON_SECRET and a scheduler, see the README."}
                </>
              }
            />
            <div className="px-5 pb-4">
              <NotificationsPanel publicKey={vapidPublicKey()} devices={devices} />
            </div>
          </Section>

          <section aria-labelledby="set-export" className={`${card} px-5 pt-3.5 pb-4`}>
            <h2 id="set-export" className="font-semicond m-0 mb-1 text-[15px]">Export</h2>
            <p className="mb-3 text-[14px] text-muted">
              Download everything (tasks, goals, habits, numbers, journal and reviews) as JSON, or one table as CSV.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a href="/api/export?format=json" className={btn.primary}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />
                </svg>
                Export all (JSON)
              </a>
              <form action="/api/export" method="get" className="flex flex-wrap items-center gap-2.5">
                <input type="hidden" name="format" value="csv" />
                <select
                  name="table"
                  aria-label="Table to export"
                  defaultValue="tasks"
                  className="h-10 rounded-[9px] border border-edge-2 bg-card px-2.5 text-ink"
                >
                  {EXPORT_TABLES.map((t) => (
                    <option key={t} value={t}>{TABLE_LABELS[t]}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center rounded-[9px] border border-edge-2 bg-card px-3.5 font-bold text-ink hover:bg-raised"
                >
                  Export CSV
                </button>
              </form>
            </div>
          </section>

          <section aria-labelledby="set-ai" className={`${card} px-5 pt-3.5 pb-4`}>
            <h2 id="set-ai" className="font-semicond m-0 mb-3 text-[15px]">AI connections</h2>
            <AiConnections />
          </section>

          <Section title="Billing and refunds" id="set-billing">
            {!user.isOwner && (
              <Row title="Your registration" hint="Status, renewal date and receipts"><Link href="/account" className="font-semibold text-accent-hover underline underline-offset-2">Account</Link></Row>
            )}
            <Row title="Billing and refunds" hint="14-day refund. Payments by Paddle."><Link href="/refunds" className="font-semibold text-accent-hover underline underline-offset-2">Refund policy</Link></Row>
            <Row title="Terms of service"><Link href="/terms" className="font-semibold text-accent-hover underline underline-offset-2">Read</Link></Row>
            <Row title="Privacy policy"><Link href="/privacy" className="font-semibold text-accent-hover underline underline-offset-2">Read</Link></Row>
          </Section>

          <section aria-label="Session" className="flex flex-col gap-2.5">
            {weakPassword && (
              <p className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-[13px] text-warn-ink">
                Your password (APP_PASSWORD) is shorter than 12 characters. Use a longer one: login attempts are rate-limited, but a long password is the real protection.
              </p>
            )}
            <div className="flex flex-col gap-3 sm:flex-row">
              {/* ReplayIntro has its own classes; size it to match the Log out button. */}
              <div className="flex-1 [&>button]:h-[46px] [&>button]:w-full [&>button]:rounded-[10px] [&>button]:bg-card [&>button]:font-bold">
                <ReplayIntro />
              </div>
              <form action={logout} className="flex-1">
                <button className="inline-flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border-[1.5px] border-accent bg-card font-bold text-accent-hover hover:bg-accent-soft">
                  <IconLogout size={16} /> Log out
                </button>
              </form>
            </div>
            <p className="text-[13px] text-dim">
              {sessionUntil
                ? user.isOwner
                  ? `Remembered on this device until ${sessionUntil}. To sign out every device, change APP_PASSWORD or SESSION_SECRET.`
                  : `Remembered on this device until ${sessionUntil}. To sign out every device, reset your password.`
                : "Signed in on this device."}
            </p>
          </section>
        </div>

        <section aria-labelledby="set-tags" className={card}>
          <h2 id="set-tags" className="font-semicond m-0 px-5 pt-3.5 pb-2 text-[15px]">
            Tags <span className="font-medium text-dim">· {tags.length}</span>
          </h2>
          {tags.length ? (
            <ul>
              {tags.map((t) => (
                <TagChip key={t.tag} tag={t.tag} count={t.count} />
              ))}
            </ul>
          ) : (
            <p className="border-t border-rule px-5 py-2.5 text-[14px] text-dim">No tags yet. Use #tag in quick add.</p>
          )}
          <h2 className="font-semicond m-0 border-t border-edge px-5 pt-4 pb-2 text-[15px]">Goal categories</h2>
          <ul>
            {categories.map((c) => (
              <li key={c.name} className="flex justify-between gap-3 border-t border-rule px-5 py-[9px]">
                <span className="font-semibold">{c.name[0].toUpperCase() + c.name.slice(1)}</span>
                <span className="text-dim tabular-nums">{c.count}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Page>
  );
}
