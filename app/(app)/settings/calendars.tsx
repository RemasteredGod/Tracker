import { disconnectCalendar } from "@/app/calendar-connect-actions";
import { availableProviders, listConnections, type ConnectionInfo } from "@/lib/calendar-connections";
import { btn } from "@/components/ui";
import { AddCalendarLink } from "./calendars-client";

const FLASH: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "Calendar connected." },
  denied: { text: "You didn’t allow access, so nothing was connected.", bad: true },
  failed: { text: "Couldn’t connect that calendar. Please try again.", bad: true },
  unavailable: { text: "Calendar connections are not available yet.", bad: true },
};

const PROVIDER_LABEL = { google: "Google Calendar", microsoft: "Outlook", ics: "Calendar link" } as const;

function Connect({ href, label, ready }: { href: string; label: string; ready: boolean }) {
  return ready ? (
    // A plain link: the browser must leave for Google or Microsoft, so no client-side routing.
    <a href={href} className={btn.secondary}>{label}</a>
  ) : (
    <span className="flex flex-col items-start gap-0.5">
      <button type="button" disabled className={btn.secondary}>{label}</button>
      <span className="text-[12px] text-dim">Not available yet</span>
    </span>
  );
}

function statusText(c: ConnectionInfo): { text: string; bad: boolean } {
  if (c.status === "needs_reconnect") return { text: "Needs to be reconnected", bad: true };
  if (c.status === "error") return { text: c.lastError ?? "Couldn’t be read just now", bad: true };
  if (c.provider === "google") {
    if (c.pushError) return { text: c.pushError, bad: true };
    if (c.writes && c.hasYearlongCalendar) return { text: "Connected · your Yearlong items go to its “Yearlong” calendar", bad: false };
    if (!c.writes) return { text: "Connected, read-only (write access wasn’t given)", bad: false };
  }
  return { text: "Connected", bad: false };
}

/** Settings → Calendars: the customer's own read-only calendars. Rendered only when the feature is on. */
export async function CalendarsSection({ userId, flash }: { userId: string; flash?: string }) {
  const can = availableProviders();
  if (!can.ics) return null; // feature flag off (or no encryption key): the section stays hidden
  const connections = await listConnections(userId);
  const note = flash ? FLASH[flash] : undefined;

  return (
    <section aria-labelledby="set-calendars-title" id="set-calendars" className="flex min-w-0 scroll-mt-4 flex-col overflow-hidden rounded-xl border border-edge bg-card">
      <h2 id="set-calendars-title" className="font-semicond m-0 px-5 pt-3.5 pb-1 text-[15px]">Calendars</h2>
      <p className="px-5 pb-3 text-[13px] text-dim">
        Show your events on the Calendar and day views. Yearlong never changes your own events. With Google, it can also keep a separate “Yearlong” calendar with your dated tasks, bookings and goals.
      </p>
      {note && <p role="status" className={`mx-5 mb-3 rounded-lg px-3 py-2 text-[13px] ${note.bad ? "bg-accent-soft text-warn-ink" : "bg-raised text-ink"}`}>{note.text}</p>}

      {connections.length > 0 && (
        <ul className="border-t border-rule">
          {connections.map((c) => {
            const s = statusText(c);
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-rule px-5 py-3 first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{c.title}</span>
                  <span className={`text-[13px] ${s.bad ? "text-warn-ink" : "text-dim"}`}>{PROVIDER_LABEL[c.provider]} · {s.text}</span>
                </div>
                {c.status === "needs_reconnect" && c.provider !== "ics" && (
                  <a href={`/api/calendar/${c.provider}/start`} className={btn.secondary}>Reconnect</a>
                )}
                <form action={disconnectCalendar} className="flex flex-wrap items-center gap-2.5">
                  <input type="hidden" name="id" value={c.id} />
                  {c.provider === "google" && c.hasYearlongCalendar && (
                    <label className="flex items-center gap-1.5 text-[13px] text-muted">
                      <input type="checkbox" name="deleteYearlong" className="size-4" />
                      Also delete the “Yearlong” calendar in Google
                    </label>
                  )}
                  <button type="submit" className={btn.danger}>Disconnect</button>
                </form>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-start gap-2.5 border-t border-rule px-5 py-3.5">
        <Connect href="/api/calendar/google/start" label="Connect Google" ready={can.google} />
        <Connect href="/api/calendar/microsoft/start" label="Connect Microsoft" ready={can.microsoft} />
      </div>
      <div className="border-t border-rule px-5 py-3.5">
        <AddCalendarLink />
      </div>
    </section>
  );
}
