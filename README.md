# Tracker

A private, single-user tracker for tasks, calendar, goals, habits and growth. It's built with Next.js and Supabase and deploys to Vercel. See [FEATURES.md](FEATURES.md) for the full plan.

**Status:** login, dashboard (phone, tablet, wide desktop and vertical-monitor layouts), quick add, task and habit check-off, Google Calendar (read-only) and layout settings are done. The Tasks, Calendar, Goals, Tracker and Growth pages are placeholders for now.

## Setup

1. **Supabase:** create a project. In **SQL Editor**, run `supabase/schema.sql`. To get sample data, run `supabase/seed.sql` as well.
2. **Env:** copy `.env.example` to `.env.local` and fill in these values:
   - `APP_USER_ID` and `APP_PASSWORD`: your login.
   - `SESSION_SECRET`: generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: from Supabase → Project Settings → API. The key is server-only.
   - `GOOGLE_CALENDAR_ICS_URL` (optional): from Google Calendar → Settings → your calendar → *Secret address in iCal format*.
   - `APP_URL` (production): your public URL, e.g. `https://tracker.example.com`, with no trailing slash. AI apps use it to sign in (see [AI connectors](#ai-connectors-claude-chatgpt-gemini-and-other-mcp-apps)). Leave it empty locally.
3. **Run locally:** `npm install`, then `npm run dev`, then open http://localhost:3000.
4. **Deploy:** push to GitHub, import the repo in Vercel, and add the same env vars under Project → Settings → Environment Variables.

Changing `APP_USER_ID` or `APP_PASSWORD` signs out every device. It does not disconnect AI apps: use **Settings → AI connections → Disconnect all** for that.

## Public landing page (day calendar and booking)

Visitors who aren't signed in land on a public day calendar at `/` (also at `/public` and `/today`):

- **Day calendar.** An hour-by-hour timeline of your tasks for the day, including upcoming repeats of recurring tasks, with done/pending counts and a progress bar. Visitors can step through today and the next 13 days (`?date=YYYY-MM-DD`). Google Calendar events show only as **Busy**, without titles. Notes, tags, goals and habits are never shown. The heading uses `APP_DISPLAY_NAME` and never shows the login ID.
- **Book a slot.** Visitors pick a free 30-minute slot inside `BOOKING_HOURS` (default `10-18`, in `APP_TIMEZONE`; set `off` to disable) and enter a name, an email and an optional note. A slot is free when it starts at least an hour ahead and doesn't overlap a timed task, a timed Google event or another booking. You get a push notification for each booking. Bookings show on **Calendar** (yellow), with the visitor's details, IP and a **Cancel** button.
- **Captcha.** Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (free at Cloudflare → Turnstile) to use Cloudflare Turnstile. Without them, a built-in arithmetic captcha is used, which is weaker. Redeploy after setting the keys, because the CSP is built at build time.
- **IP tracking and limits.** Each booking stores the visitor's IP and browser. Each IP can make 2 bookings per 24 hours and hold 1 upcoming booking. There are 20 bookings per 24 hours in total. 10 failed captchas lock that IP out of booking for an hour.

Run the `bookings` section of `supabase/schema.sql` once to turn booking on. Until then the page shows "Booking isn't available right now". Everything else still needs a login: use **Sign in** in the corner.

## Layouts

| Screen | Layout |
|---|---|
| < 640px | Phone: bottom tabs and a floating quick-add button |
| 640px+ | Tablet or laptop: top bar with a drawer and a 2-column grid |
| 1440px+ landscape | Wide: sidebar, 3-column grid and a today panel |
| Portrait, 700px+ wide, 1100px+ tall, with a mouse | Vertical monitor: icon rail and stacked sections |

If your rotated monitor isn't detected, go to **Settings → Layout** and force Vertical or Horizontal. The setting is saved per device.

## Quick add

`Gym tomorrow 7am #health !high every week` creates a task with a title, date, time, tag, priority and recurrence. Press **N** on desktop to focus the quick-add field.

As you type, the date, time, repeat, tags and priority it found appear as chips under the field. Click a chip, or the calendar icon, to open the picker: shortcuts (Today, Tomorrow, This weekend, Next week), a month calendar, a time, and a repeat rule. If you press Enter with no date, the picker opens and asks when the task is due. Press Enter again to add it without one.

Repeat rules work like Google Calendar's:

| Type | Result |
| --- | --- |
| `daily`, `every other day`, `every 3 days` | Every N days |
| `weekdays`, `weekends`, `every mon and wed`, `every 2 weeks` | Weekly on the given days |
| `monthly` | Monthly on that day of the month |
| `yearly` | Every year on that date |
| `x5` or `5 times` | Stops after 5 occurrences |

The picker also offers "Monthly on the last Fri" and a **Custom…** editor: every N days, weeks, months or years, which weekdays, and ends never, on a date, or after N times.

Completing a repeating task creates the next one.

On the **Calendar**, click an empty half hour (week or day view) or an empty spot in a day (month view) to add a task there. You can also use the **Add task** button.

### Upgrading an existing database

Re-run `supabase/schema.sql`. It is safe to run again. It adds `goal_milestones.done_at` and allows the new repeat rules on `tasks.recurrence`.

## Repeats, snooze and undo

- **The calendar shows upcoming repeats** of a repeating task as faded, dashed items. Only the current one is a real task; the next is created when you complete it.
- **Task panel buttons:** **Tomorrow** and **Next week** move a task. **Skip this one** jumps a repeating task to its next date.
- **Overdue list:** **Move all to today** moves every overdue task.
- **Undo:** completing, deleting, skipping, snoozing and moving all show a toast with **Undo**. It lasts about 6 seconds.

## Date and time format

In Settings → Calendar and time, choose:

- **Date order:** `4 Dec` or `Dec 4`. This also decides whether `12/1` in quick add means 12 Jan or 1 Dec.
- **Time format:** 24-hour or 12-hour.

The choice is saved on each device, like the theme.

## Install as an app

- **Chrome, Edge, Android:** Settings → **Install app**, or the browser's menu → Install.
- **iPhone, iPad:** Safari → Share → **Add to Home Screen**.

Pages you have opened work offline. Signing out clears the saved copies.

## Reminders (push notifications)

Tasks with a time remind you at that time by default. Change it under **Remind me** in the task panel, from 5 min to 1 day before, or none. You also get a morning summary of today's tasks, overdue tasks and habits.

1. **Make keys:** run `npm run vapid` once. Put the two keys in `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
2. **Set the rest:** set `CRON_SECRET` to a long random string. Optionally set `VAPID_SUBJECT` (`mailto:you@example.com`) and `REMINDER_DIGEST_HOUR` (default `8`, or `off`). Redeploy.
3. **Schedule it every minute.** Vercel's free plan only runs cron jobs once a day, so use Supabase's scheduler instead (free):
   1. In Supabase → Database → Extensions, enable **pg_cron** and **pg_net**.
   2. Run the commented `cron.schedule` lines at the end of `supabase/schema.sql`, with your app URL and `CRON_SECRET` filled in.
   3. Any other scheduler that calls `GET /api/cron/reminders` with `Authorization: Bearer <CRON_SECRET>` works too.
4. **Turn on each device:** Settings → Notifications → **Turn on for this device**, then **Send test**. On iPhone and iPad, install the app to the Home Screen first; Apple only allows web push for installed apps.

Reminders more than 3 hours late (for example after downtime) are dropped instead of sent.

## AI connectors (Claude, ChatGPT, Gemini and other MCP apps)

The app is also an [MCP](https://modelcontextprotocol.io) server at `/api/mcp`, so AI apps can read and change your tracker. They can see your day, list, add, update, complete and delete tasks, move overdue tasks to today, check off habits, update goals and milestones, and read and write the journal (with mood). They can't see your calendar events or anyone's bookings.

Every app connects the same way: you give it the connector URL, it opens your tracker's sign-in page, you sign in (if you aren't already) and press **Allow**. You can disconnect any of them at any time.

### Set up once

1. **Database:** re-run `supabase/schema.sql`. It adds `oauth_clients`, `oauth_codes`, `oauth_tokens` and `agent_activity`, and is safe to run again.
2. **`APP_URL`:** set it in Vercel to your public URL, e.g. `https://tracker.example.com` (no trailing slash), and redeploy. AI apps compare this address character for character. Without it the Vercel production URL is used, and Settings shows a warning. Preview deployments refuse AI sign-ins on purpose (`404 wrong_host`).
3. **Connector URL:** copy it from **Settings → AI connections** (it's `https://<your-site>/api/mcp`).

### Connect an app

Menu names change from time to time; look for "custom connector", "MCP server" or "developer mode".

- **Claude (web, desktop and mobile):** on claude.ai, **Settings → Connectors → Add custom connector**, paste the URL, then **Connect**. Connectors you add on the web also show up in the desktop and mobile apps. On a Team or Enterprise plan an owner may have to add it first.
- **Claude Code:** `claude mcp add --transport http tracker https://<your-site>/api/mcp`, then inside Claude Code run `/mcp`, pick **tracker** and **Authenticate**.
- **ChatGPT:** **Settings → Apps & Connectors → Advanced settings**, turn on **Developer mode**, then **Create** a connector with the URL and **OAuth** authentication.
- **Gemini app:** add a custom app (developer mode) with the URL. If it asks for an **OAuth Client ID and secret** (under *Additional settings → Show more*), its own registration didn't work: create them under **Settings → AI connections → Add an app manually**, with the redirect URI Gemini shows and *This app needs a client secret* ticked, and paste them into Gemini. If Gemini stops after you press Allow and never finishes, remove the app in Gemini and try again.
- **Gemini CLI:** `gemini mcp add --transport http tracker https://<your-site>/api/mcp`, then inside Gemini CLI run `/mcp auth tracker`. If sign-in fails with an error about redirect URIs, run `/mcp auth tracker` again.
- **Codex:** `codex mcp add tracker --url https://<your-site>/api/mcp`, then `codex mcp login tracker`.
- **Cursor:** add `{ "mcpServers": { "tracker": { "url": "https://<your-site>/api/mcp" } } }` to `~/.cursor/mcp.json` (or **Settings → MCP → Add**), then click **Connect** next to it.
- **VS Code:** run **MCP: Add Server… → HTTP**, paste the URL and name it `tracker` (or add `{ "servers": { "tracker": { "type": "http", "url": "https://<your-site>/api/mcp" } } }` to `.vscode/mcp.json`), then **Start** it and allow the sign-in.
- **Any other MCP agent:** use Streamable HTTP with OAuth and the same URL.

On the consent page, check the app's name and where it returns to. Apps that publish their own metadata (Claude, ChatGPT) are marked **verified**, with their domain. Self-registered apps show the name they chose, and the page warns you if a well-known name returns somewhere unexpected or only to this computer. Press **Allow** only for an app you just started connecting.

### See and revoke

**Settings → AI connections** shows:
- every connected app, with its domain, when it was connected and when it was last used;
- **Disconnect** for each app, and **Disconnect all**. The app's next request is refused and it has to ask you again. Nothing in your tracker is deleted;
- the recent changes AI apps made, each labelled with the app's name.

AI tokens are separate from your browser login: **changing your password does not disconnect AI apps.** After a password change or a suspected leak, press **Disconnect all**. If you change `APP_URL`'s host, also press **Disconnect all** and reconnect each app.

Sign-in uses OAuth 2.1 with PKCE. Access tokens last an hour and refresh tokens 90 days (each refresh gives a new one); only hashes are stored. Once connected, the app's provider (Anthropic, OpenAI, Google…) receives the tracker data the AI reads. See [SECURITY.md](SECURITY.md#ai-connectors-mcp-and-oauth-added-dec-2026-f-002).

### Troubleshooting

- **"Can't connect this app" on the consent page:** the app sent an unknown client ID or a return address it didn't register. Remove the connector in the app and add it again.
- **`{"error":"wrong_host"}`:** you're on a different address than `APP_URL`. Use the connector URL from Settings.
- **The app says it's unauthorized after working before:** it was disconnected, or hasn't been used for 90 days. Connect it again.
- **Test the server yourself:** `npx @modelcontextprotocol/inspector`, choose *Streamable HTTP*, paste the URL and run the OAuth flow.

### Local test scripts

`scripts/oauth-mcp-smoke.mjs` runs the whole flow (discovery, registration, consent, tokens, every tool, refresh, revoke, disconnect, limits) against `next dev` and an in-memory database stand-in (`scripts/mock-postgrest.mjs`). The header of the script shows how to start both. `npm run session-cookie` prints a session cookie for your `.env.local`, for testing with `curl`. Never point these at your real database.

### Morning check-in

The connector offers a **morning_checkin** prompt. It reviews yesterday's unfinished tasks, plans today, checks off habits and saves a journal entry with your mood. To have Claude Cowork start it every morning, create a scheduled task (for example weekdays at 8:00) with the prompt text shown under **Settings → AI connections → Morning check-in prompt**.
