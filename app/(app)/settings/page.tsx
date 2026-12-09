import { cookies } from "next/headers";
import { initFormat } from "@/lib/format";
import { logout } from "@/app/actions";
import { IconLogout } from "@/components/icons";
import { ReplayIntro } from "@/components/onboarding";
import { Card, Page, PageTitle } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { getCalendarEvents } from "@/lib/calendar";
import { appTimeZone, zoned } from "@/lib/dates";
import { SESSION_COOKIE } from "@/lib/session";
import { db, must } from "@/lib/supabase";
import { decodeJwt } from "jose";
import { listSubscriptions, vapidPublicKey } from "@/lib/push";
import { AiConnections } from "./ai-connections";
import { InstallApp, NotificationsPanel } from "./notifications";
import { CalendarRefresh, ClockPicker, DateOrderPicker, LayoutPicker, TagChip, ThemePicker } from "./settings-client";

export const metadata = { title: "Settings - Tracker" };

const DEFAULT_CATEGORIES = ["health", "career", "finance", "learning", "personal"];

function Row({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-rule py-4 first:pt-0 last:border-0 last:pb-0 md:flex-row md:items-center md:justify-between md:gap-6">
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        {hint && <span className="text-xs text-dim">{hint}</span>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default async function SettingsPage() {
  const fmt = await initFormat();
  await requireSession();
  const store = await cookies();
  const layout = store.get("layout")?.value;
  const mode = layout === "vertical" || layout === "horizontal" ? layout : "auto";
  const themeCookie = store.get("theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "system" ? themeCookie : "dark";
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;

  let tags: { tag: string; count: number }[] = [];
  let categories = DEFAULT_CATEGORIES;
  try {
    const rows = must<{ tags: string[] }[]>(await db().from("tasks").select("tags").limit(20_000));
    const counts = new Map<string, number>();
    for (const r of rows) for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    tags = [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count);
    const goalCats = must<{ category: string }[]>(await db().from("goals").select("category"));
    categories = [...new Set([...DEFAULT_CATEGORIES, ...goalCats.map((g) => g.category)])];
  } catch {
    // Database not set up yet: show the rest of the settings anyway.
  }

  let devices: { id: string; label: string | null; created_at: string }[] = [];
  try {
    devices = (await listSubscriptions()).map((d) => ({ id: d.id, label: d.label, created_at: d.created_at }));
  } catch {}
  const weakPassword = (process.env.APP_PASSWORD ?? "").length < 12;
  const cronReady = Boolean(process.env.CRON_SECRET?.trim());
  const digest = process.env.REMINDER_DIGEST_HOUR?.trim() || "8";

  const { status } = await getCalendarEvents(today, today, tz);
  let sessionUntil: string | null = null;
  try {
    const exp = decodeJwt(store.get(SESSION_COOKIE)?.value ?? "").exp;
    if (exp) sessionUntil = zoned(new Date(exp * 1000), tz).iso;
  } catch {}

  return (
    <Page className="mx-auto w-full max-w-3xl">
      <PageTitle>Settings</PageTitle>

      <Card label="Appearance" className="p-5">
        <h2 className="pb-4 text-base font-semibold">Appearance</h2>
        <Row title="Theme">
          <ThemePicker current={theme} />
        </Row>
        <Row title="Layout" hint="Saved on this device only">
          <LayoutPicker current={mode} />
        </Row>
        <Row title="Intro" hint="Walk through the first-run tour again">
          <ReplayIntro />
        </Row>
      </Card>

      <Card label="App and notifications" className="p-5">
        <h2 className="pb-4 text-base font-semibold">App and notifications</h2>
        <Row title="Install" hint="Open Tracker from your home screen or taskbar, like an app. Pages you’ve opened work offline.">
          <InstallApp />
        </Row>
        <Row
          title="Notifications"
          hint={
            <>
              Reminders for tasks with a time (set “Remind me” on a task) and a morning summary
              {digest === "off" ? " (off)" : ` at ${digest.padStart(2, "0")}:00`}.
              {!cronReady && " Reminders also need CRON_SECRET and a scheduler, see the README."}
            </>
          }
        >
          <span />
        </Row>
        <NotificationsPanel publicKey={vapidPublicKey()} devices={devices} />
      </Card>

      <Card label="Calendar and time" className="p-5">
        <h2 className="pb-4 text-base font-semibold">Calendar and time</h2>
        <Row title="Date order" hint="How dates are shown, and how 12/1 is read in quick add">
          <DateOrderPicker order={fmt.order} clock={fmt.clock} />
        </Row>
        <Row title="Time format">
          <ClockPicker order={fmt.order} clock={fmt.clock} />
        </Row>
        <Row title="Week starts on" hint="Monday (fixed)">
          <span className="text-muted">Monday</span>
        </Row>
        <Row title="Timezone" hint={<>Set with the <span className="font-mono">APP_TIMEZONE</span> env var</>}>
          <span className="font-mono text-ink">{tz}</span>
        </Row>
        {(status.configured || status.error) && (
        <Row
          title="Google Calendar · read-only"
          hint={
            !status.configured
              ? "Not connected. Set GOOGLE_CALENDAR_ICS_URL to your calendar’s secret iCal address."
              : status.error
                ? status.error
                : `From your secret iCal address · cached 10 min · synced ${status.syncedMinutesAgo ? `${status.syncedMinutesAgo} min ago` : "just now"}`
          }
        >
          {status.configured && <CalendarRefresh />}
        </Row>
        )}
      </Card>

      <Card label="Tags and goal categories" className="p-5">
        <h2 className="pb-4 text-base font-semibold">Tags and goal categories</h2>
        <Row title="Tags" hint="Created when you use #tag in quick add. Removing a tag removes it from every task.">
          <span />
        </Row>
        <div className="flex flex-wrap gap-1.5 pb-4">
          {tags.length ? tags.map((t) => <TagChip key={t.tag} tag={t.tag} count={t.count} />) : <span className="text-[13px] text-dim">No tags yet.</span>}
        </div>
        <Row title="Goal categories" hint="Type a new one when creating a goal.">
          <span />
        </Row>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((c) => (
            <span key={c} className="rounded-md bg-raised px-2.5 py-1 text-[13px] text-muted">{c[0].toUpperCase() + c.slice(1)}</span>
          ))}
        </div>
      </Card>

      <Card label="AI connections" className="p-5">
        <h2 className="pb-4 text-base font-semibold">AI connections</h2>
        <AiConnections />
      </Card>

      <Card label="Data" className="p-5">
        <h2 className="pb-4 text-base font-semibold">Data</h2>
        <Row title="Export everything" hint="Tasks, goals, habits, numbers, journal and reviews">
          <div className="flex flex-wrap gap-2">
            <a href="/api/export?format=json" className="inline-flex h-9 items-center rounded-lg border border-edge bg-card px-3.5 font-medium hover:bg-raised">JSON</a>
            <a href="/api/export?format=csv&table=tasks" className="inline-flex h-9 items-center rounded-lg border border-edge bg-card px-3.5 font-medium hover:bg-raised">Tasks CSV</a>
            <a href="/api/export?format=csv&table=habit_logs" className="inline-flex h-9 items-center rounded-lg border border-edge bg-card px-3.5 font-medium hover:bg-raised">Habits CSV</a>
          </div>
        </Row>
      </Card>

      <Card label="Session" className="p-5">
        {weakPassword && (
          <p className="mb-4 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn-ink">
            Your password (APP_PASSWORD) is shorter than 12 characters. Use a longer one: login attempts are rate-limited, but a long password is the real protection.
          </p>
        )}
        <Row title="Session" hint={sessionUntil ? `Remembered on this device until ${sessionUntil}. To sign out every device, change APP_PASSWORD or SESSION_SECRET.` : "Signed in on this device"}>
          <form action={logout}>
            <button className="inline-flex h-9 items-center gap-2 rounded-lg border border-warn/30 px-3.5 font-medium text-warn-ink hover:bg-warn/10">
              <IconLogout size={15} /> Log out
            </button>
          </form>
        </Row>
      </Card>
    </Page>
  );
}
