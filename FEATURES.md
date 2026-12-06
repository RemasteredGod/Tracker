# Personal Tracker: Feature Plan

A private web app for one person (you). It opens on any device (phone, tablet, Windows desktop, and a **vertical monitor**), stores its data in **Supabase**, runs on **Vercel**, and uses a single login ID and password that you set in env variables.

---

## 1. Tech Stack (minimal setup)

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Deploys to Vercel with no configuration. API routes and the UI live in one repo. |
| Styling | **Tailwind CSS** | Makes it easy to build responsive layouts, including portrait and vertical-monitor breakpoints. |
| Database | **Supabase (Postgres only)** | Stores the data. **Supabase Auth is not used.** |
| DB access | Server-side only, using the Supabase **service role key** | The key never reaches the browser. Every query goes through Next.js server code. |
| Hosting | **Vercel** | Free tier is enough. Env vars are set in the Vercel dashboard. |
| PWA | Web manifest and icons | Lets you "Add to Home Screen" on phone and tablet so it feels like an app. |

---

## 2. Login (no Supabase Auth)

- A single login page asks for an **ID** and a **password**.
- Both values come from env variables (`APP_USER_ID`, `APP_PASSWORD`).
- On a successful login, the server sets a **signed, httpOnly, secure session cookie** (signed with `SESSION_SECRET`).
- **Middleware** protects every page and API route. Without a valid cookie, you are redirected to `/login`.
- A "Remember me" option keeps the session for 30 days, so you don't log in again on every device.
- A logout button clears the cookie.
- Basic brute-force protection: a short delay after each wrong attempt.
- You can be logged in on your phone, tablet, and PC at the same time. All of them read and write the same Supabase data.

---

## 3. Environment Variables

These go in `.env.local` for local development, which is **git-ignored and never committed**, and in **Vercel → Project → Settings → Environment Variables** for production.

```env
# Login
APP_USER_ID=your-id
APP_PASSWORD=your-strong-password
SESSION_SECRET=long-random-string-32+chars

# Supabase
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxxx        # server-only, never exposed

# Google Calendar (see section 5.3)
GOOGLE_CALENDAR_ICS_URL=https://calendar.google.com/calendar/ical/.../basic.ics   # Option A
# GOOGLE_CLIENT_ID=...                # Option B (two-way sync)
# GOOGLE_CLIENT_SECRET=...
# GOOGLE_REFRESH_TOKEN=...

# Misc
APP_TIMEZONE=Asia/Kolkata
```

A `.env.example` file with empty values will be committed so you know which variables to fill in.

---

## 4. Responsive Layout and Vertical Monitor Support

The layout adapts to both **screen width and orientation**, not just width.

| Screen | Detection | Layout |
|---|---|---|
| **Phone** (<640px) | width | One column. **Bottom tab bar** (Dashboard, Tasks, Calendar, Goals, Tracker). Floating "+" button for quick add. |
| **Tablet portrait** | width 640–1024 + portrait | Two-column dashboard. Collapsible side nav. |
| **Tablet landscape / laptop** | width ≥1024 + landscape | Left sidebar plus a 2–3 column dashboard grid. |
| **Wide desktop** | width ≥1440 + landscape | Sidebar, main area, and a right panel (today's agenda). |
| **Vertical monitor** | `orientation: portrait` **and** height ≥1400px | **Stacked layout** that uses the tall height: Today's agenda at the top, then Tasks, then Habit tracker, then Goals progress, then a mini calendar. The sidebar collapses to an icon rail so no width is wasted. |

Other layout features:
- **Layout toggle** in Settings: Auto / Force Vertical / Force Horizontal, saved per device in localStorage.
- **Dark and light mode** (follows the system setting, with a manual toggle).
- Touch-friendly controls: swipe to complete or delete a task on mobile, drag-and-drop on desktop.

---

## 5. Features

### 5.1 Dashboard (Home)
- Greeting, today's date, and the current streak summary.
- **Today's tasks** (due today plus overdue).
- **Today's calendar events** from Google Calendar.
- **Habit check-in** for today (one tap per habit).
- **Goal progress bars** for active goals.
- A small **growth snapshot**: tasks done this week and habit completion %.

### 5.2 Tasks
- Create, edit, and delete tasks.
- Fields: title, notes, due date and time, priority (Low/Med/High), status (Todo / In Progress / Done), tags, optional **linked goal**.
- Views: **List**, **Today**, **Upcoming**, **Kanban board** (Todo / Doing / Done).
- Subtasks or checklist inside a task.
- Recurring tasks (daily, weekly, monthly, custom).
- Filter by tag, priority, or goal. Search.
- Quick-add bar that understands simple text, for example "Gym tomorrow 7am #health".

### 5.3 Calendar + Google Calendar
- An in-app calendar with **Month / Week / Day / Agenda** views. Agenda is the default on phones and vertical screens.
- Shows **app tasks** (by due date) and **Google Calendar events** together, color-coded.
- **Google Calendar integration** has two options:
  - **Option A: Read-only (minimal setup, recommended to start).** Uses your Google Calendar's **"Secret address in iCal format"**. You paste one URL into the env variables. No OAuth and no Google Cloud project. Events are shown but can't be edited from the app.
  - **Option B: Two-way sync (later, if you need it).** Uses Google OAuth with a refresh token stored in env, so you can create and edit Google events from the app. This needs a Google Cloud project to be set up once.
- Events are cached briefly (about 5–15 minutes) to keep the app fast.

### 5.4 Goals
- Create goals with a title, description, category (Health, Career, Finance, Learning, Personal, …), and a **target date**.
- Goal types:
  - **Milestone-based**: a checklist of milestones.
  - **Numeric**: for example, "Read 24 books" or "Save ₹1,00,000", with current and target values.
  - **Task-linked**: progress is calculated automatically from the linked tasks you complete.
- Progress bar and % complete.
- Status: Active / Paused / Completed / Dropped.
- Timeframes: Yearly, Quarterly, Monthly, Weekly goals.
- Optional short reflection note when a goal is completed.

### 5.5 Habit / Daily Tracker
- Define habits, for example Gym, Read 30 min, No sugar, or Meditate.
- Frequency: daily, specific weekdays, or X times per week.
- Check off a habit with **one tap** per day.
- **Streaks**: current and best.
- A **heatmap** shows completion over the year (GitHub-style).
- Numeric trackers (optional): water glasses, weight, sleep hours, mood (1–5), and so on, logged per day.

### 5.6 Growth (Analytics and Reflection)
- **Charts**:
  - Tasks completed per day, week, and month.
  - Habit completion % over time.
  - Goal progress over time.
  - Numeric trackers over time (weight, sleep, mood trends).
- **Weekly review page**: an auto-generated summary (done vs planned, best habit, missed habits) plus a text box for your own reflection.
- **Journal / notes**: a short daily entry with what went well, what to improve, and lessons learned.
- Range selector: 7d / 30d / 90d / 1y.

### 5.7 Settings
- Theme (dark/light/system).
- Layout mode (Auto / Vertical / Horizontal).
- Week start day (Mon/Sun) and timezone.
- Manage tags and goal categories.
- **Export all data** as JSON or CSV for backup.
- **AI connections**: the connector URL with a Copy button, every connected AI app (name, domain, connected and last-used dates) with **Disconnect**, **Disconnect all**, an "add an app manually" form, and the recent changes AI apps made.

### 5.8 AI connectors (MCP)
- The app is an **MCP server** at `/api/mcp` (Streamable HTTP, stateless), so Claude (web, desktop, mobile, Claude Code), ChatGPT (developer mode), the Gemini app and Gemini CLI, Codex, Cursor, VS Code and other MCP agents can work with the tracker.
- **Tools:** `get_day_overview`, `list_tasks`, `add_task` (quick-add text or explicit fields), `update_task`, `complete_task` (spawns the next repeat), `delete_task`, `move_overdue_to_today`, `list_habits`, `set_habit`, `list_goals`, `update_goal_progress`, `set_milestone`, `get_journal`, `save_journal` (with mood) and `get_recent_ai_activity`, plus a `morning_checkin` prompt. Each tool says whether it is read-only, destructive or idempotent.
- **One sign-in:** a small OAuth 2.1 server for the single owner. Apps identify themselves with a Client ID Metadata Document or register themselves (RFC 7591). You approve each one on a consent page behind the normal login, with **Allow** or **Deny**. PKCE (S256), `resource` binding (RFC 8707), `iss` in the response (RFC 9207), and refresh tokens that rotate on every use.
- **Revoke any time:** Settings → AI connections → **Disconnect** (or **Disconnect all**). Every MCP call re-checks its token in the database, so the app's next call is refused.
- AI apps never see calendar events or visitor bookings.

---

## 6. Database (Supabase tables)

Because there is a single user, no `user_id` columns are needed.

| Table | Key Columns |
|---|---|
| `tasks` | id, title, notes, due_at, priority, status, tags[], goal_id, parent_id, recurrence, completed_at, created_at, updated_at |
| `goals` | id, title, description, category, type, target_value, current_value, unit, timeframe, target_date, status, created_at |
| `goal_milestones` | id, goal_id, title, done, order |
| `habits` | id, name, icon, color, frequency, target_per_week, archived, created_at |
| `habit_logs` | id, habit_id, date, done (unique on habit_id + date) |
| `metrics` | id, name, unit (for example weight/kg, sleep/hrs, mood/1-5) |
| `metric_logs` | id, metric_id, date, value |
| `journal_entries` | id, date (unique), went_well, improve, notes |
| `weekly_reviews` | id, week_start, summary_json, reflection |
| `oauth_clients` | id (registered id or metadata URL), name, redirect_uris[], secret_hash, kind, client_uri, approved_at, last_used_at |
| `oauth_codes` | code_hash, client_id, redirect_uri, code_challenge, expires_at |
| `oauth_tokens` | token_hash, client_id, kind (access/refresh), expires_at |
| `agent_activity` | id, client_id, client_name, tool, summary, created_at |

- **Row Level Security is ON with no public policies.** The anon key can't read anything, and only the server, using the service role key, can access the data.
- An SQL migration file (`supabase/schema.sql`) will be provided so you paste it once into the Supabase SQL editor.

---

## 7. Pages and Routes

```
/login              Login page (public)
/                   Dashboard
/tasks              Tasks (list / today / upcoming / kanban)
/calendar           Calendar (month / week / day / agenda) + visitor bookings
/goals              Goals list
/goals/[id]         Goal detail + milestones + linked tasks
/tracker            Habits + numeric trackers + heatmap
/growth             Charts, weekly review, journal
/settings           Preferences + export + AI connections
/oauth/authorize    Consent page for an AI app (behind the login)
/api/mcp            MCP server for AI apps (OAuth bearer token, never the cookie)
/api/oauth/*        OAuth endpoints: token, register, revoke (public);
                    decide (the consent decision, needs the session cookie)
/.well-known/oauth-protected-resource[/api/mcp]   Discovery (public)
/.well-known/oauth-authorization-server           Discovery (public)
/.well-known/openid-configuration                 Same document (public)
/api/cron/*         Cron jobs (CRON_SECRET)
/api/*              Other server routes (session cookie)
```

---

## 8. Setup Steps (what you'll do)

1. Create a **Supabase** project and run `schema.sql` in the SQL editor.
2. Copy the Supabase URL and service role key.
3. (Calendar Option A) In Google Calendar, go to Settings → your calendar → **Secret address in iCal format** and copy the URL.
4. Fill in `.env.local` locally, run `npm install && npm run dev`, and test.
5. Push the code to GitHub, import the repo in **Vercel**, and add the same env variables there. Then deploy.
6. Open the site on your phone or tablet and choose "Add to Home Screen".

---

## 9. Build Phases

| Phase | Scope |
|---|---|
| **1. Core** | Login, layout shell (responsive + vertical), Supabase schema, Tasks |
| **2. Tracking** | Habits, streaks, heatmap, numeric metrics |
| **3. Goals** | Goals, milestones, task-linked progress |
| **4. Calendar** | In-app calendar + Google Calendar (Option A, read-only) |
| **5. Growth** | Charts, weekly review, journal, export |
| **6. Polish** | PWA, dark mode, swipe gestures, optional Google two-way sync (Option B) |

---

## 10. Decisions to Confirm

1. **Google Calendar**: start with **read-only (Option A)**, or do you need **two-way sync (Option B)** from day one?
2. **Timezone**: is `Asia/Kolkata` correct?
3. Do you want any other numeric trackers by default (weight, sleep, water, mood, spending)?
4. **Offline use**: is online-only fine, or should the app cache data so it can be viewed offline?
