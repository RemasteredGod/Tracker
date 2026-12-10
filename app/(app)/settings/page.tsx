import { cookies } from "next/headers";
import { initFormat } from "@/lib/format";
import { logout } from "@/app/actions";
import { IconLogout } from "@/components/icons";
import { ReplayIntro } from "@/components/onboarding";
import { Page, PageTitle } from "@/components/ui";
import { displayName, requireSession } from "@/lib/auth";
import { getCalendarEvents } from "@/lib/calendar";
import { appTimeZone, zoned } from "@/lib/dates";
import { SESSION_COOKIE } from "@/lib/session";
import { db, must } from "@/lib/supabase";
import { decodeJwt } from "jose";
import { listSubscriptions, vapidPublicKey } from "@/lib/push";
import { AiConnections } from "./ai-connections";
import { InstallApp, NotificationsPanel } from "./notifications";
import { CalendarRefresh, ClockPicker, DateOrderPicker, LayoutPicker, TagChip, ThemePicker } from "./settings-client";

export const metadata = { title: "Settings - Yearlong" };

const DEFAULT_CATEGORIES = ["health", "career", "finance", "learning", "personal"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col">
      <h2 className="pb-2 text-[17px] font-bold text-accent">{title}</h2>
      {children}
    </section>
  );
}

function Row({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b border-rule py-4 last:border-0 md:flex-row md:items-center md:justify-between md:gap-6">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[16px]">{title}</span>
        {hint && <span className="text-[14px] text-dim">{hint}</span>}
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
    <Page>
      <PageTitle sub={`Signed in as ${displayName()} · single-user`}>Settings</PageTitle>

      <div className="grid grid-cols-1 gap-x-14 gap-y-10 min-[1100px]:grid-cols-2">
        <div className="flex flex-col gap-10">
          <Section title="Appearance">
            <Row title="Theme">
              <ThemePicker current={theme} />
            </Row>
            <Row title="Layout" hint="Saved on this device only">
              <LayoutPicker current={mode} />
            </Row>
            <Row title="Install" hint="Open Yearlong from your home screen or taskbar. Pages you've opened work offline.">
              <InstallApp />
            </Row>
          </Section>

          <Section title="Calendar and time">
            <Row title="Date order" hint="How dates are shown, and how 12/1 is read in quick add">
              <DateOrderPicker order={fmt.order} clock={fmt.clock} />
            </Row>
            <Row title="Time format">
              <ClockPicker order={fmt.order} clock={fmt.clock} />
            </Row>
            <Row title="Week starts on" hint="Monday (fixed)">
              <span className="font-semibold text-muted">Mon</span>
            </Row>
            <Row title="Timezone" hint={<>Set with the <span className="font-mono">APP_TIMEZONE</span> env var</>}>
              <span className="rounded-xl border border-edge-2 px-3.5 py-2 font-mono text-[14px]">{tz}</span>
            </Row>
          </Section>

          {(status.configured || status.error) && (
            <Section title="Google Calendar">
              <Row
                title={status.error ? "Can't reach Google Calendar" : `Read-only · synced ${status.syncedMinutesAgo ? `${status.syncedMinutesAgo} min ago` : "just now"}`}
                hint={status.error ?? "From your secret iCal address · cached 10 min"}
              >
                {status.configured && <CalendarRefresh />}
              </Row>
            </Section>
          )}

          <Section title="Notifications">
            <Row
              title="Reminders"
              hint={
                <>
                  Reminders for tasks with a time (set &ldquo;Remind me&rdquo; on a task) and a morning summary
                  {digest === "off" ? " (off)" : ` at ${digest.padStart(2, "0")}:00`}.
                  {!cronReady && " Reminders also need CRON_SECRET and a scheduler, see the README."}
                </>
              }
            >
              <span />
            </Row>
            <NotificationsPanel publicKey={vapidPublicKey()} devices={devices} />
          </Section>
        </div>

        <div className="flex flex-col gap-10">
          <Section title="Tags and goal categories">
            <p className="pb-2 text-[14px] text-dim">Tags · {tags.length}</p>
            <div className="flex flex-wrap gap-2 pb-4">
              {tags.length ? tags.map((t) => <TagChip key={t.tag} tag={t.tag} count={t.count} />) : <span className="text-[14px] text-dim">No tags yet. Use #tag in quick add.</span>}
            </div>
            <p className="border-t border-rule pt-4 pb-2 text-[14px] text-dim">Goal categories · {categories.length}</p>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <span key={c} className="rounded-lg bg-raised px-2.5 py-1.5 text-[14px] text-muted">{c[0].toUpperCase() + c.slice(1)}</span>
              ))}
            </div>
          </Section>

          <Section title="Data">
            <Row title="Export everything" hint="Tasks, goals, habits, numbers, journal and reviews">
              <div className="flex flex-wrap gap-2">
                <a href="/api/export?format=json" className="inline-flex h-11 items-center rounded-xl border border-edge-2 px-4 font-bold hover:bg-raised">JSON</a>
                <a href="/api/export?format=csv&table=tasks" className="inline-flex h-11 items-center rounded-xl border border-edge-2 px-4 font-bold hover:bg-raised">CSV</a>
                <a href="/api/export?format=csv&table=habit_logs" className="inline-flex h-11 items-center rounded-xl border border-edge-2 px-4 font-bold hover:bg-raised">Habits CSV</a>
              </div>
            </Row>
          </Section>

          <Section title="Help">
            <Row title="Replay the intro" hint="A one-minute tour of Today, capture and Progress">
              <ReplayIntro />
            </Row>
          </Section>

          <Section title="AI connections">
            <AiConnections />
          </Section>

          <Section title="Session">
            {weakPassword && (
              <p className="mb-3 rounded-xl bg-accent-soft px-3 py-2 text-[13px] text-warn-ink">
                Your password (APP_PASSWORD) is shorter than 12 characters. Use a longer one: login attempts are rate-limited, but a long password is the real protection.
              </p>
            )}
            <Row
              title="Remembered on this device"
              hint={sessionUntil ? `Until ${sessionUntil}. To sign out every device, change APP_PASSWORD or SESSION_SECRET.` : "Signed in on this device"}
            >
              <form action={logout}>
                <button className="inline-flex h-11 items-center gap-2 rounded-xl border border-accent px-4 font-bold text-accent hover:bg-accent-soft">
                  <IconLogout size={16} /> Log out
                </button>
              </form>
            </Row>
          </Section>
        </div>
      </div>
    </Page>
  );
}
