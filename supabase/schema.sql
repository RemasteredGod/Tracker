-- Personal Tracker schema. Paste into Supabase → SQL Editor → Run.
-- Single-user app: there are no user_id columns. Row Level Security is ON
-- with no policies, so the public anon key can read nothing; only the
-- server (service role key) can access these tables.

create extension if not exists pgcrypto;

-- ── Goals ───────────────────────────────────────────────────────────
create table if not exists goals (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text,
  category      text not null default 'personal',          -- health, career, finance, learning, personal…
  type          text not null default 'milestone'
                check (type in ('milestone', 'numeric', 'tasks')),
  target_value  numeric,                                     -- numeric goals
  current_value numeric not null default 0,                  -- numeric goals
  unit          text,                                        -- '₹', 'books', 'km'…
  timeframe     text not null default 'yearly'
                check (timeframe in ('weekly', 'monthly', 'quarterly', 'yearly')),
  target_date   date,
  status        text not null default 'active'
                check (status in ('active', 'paused', 'completed', 'dropped')),
  reflection    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists goal_milestones (
  id         uuid primary key default gen_random_uuid(),
  goal_id    uuid not null references goals(id) on delete cascade,
  title      text not null,
  done       boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists goal_milestones_goal_idx on goal_milestones(goal_id);

-- ── Tasks ───────────────────────────────────────────────────────────
create table if not exists tasks (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  notes           text,
  due_date        date,                                      -- in APP_TIMEZONE
  due_time        time,                                      -- wall-clock, optional
  priority        text not null default 'med' check (priority in ('low', 'med', 'high')),
  status          text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  tags            text[] not null default '{}',
  goal_id         uuid references goals(id) on delete set null,
  parent_id       uuid references tasks(id) on delete cascade, -- subtasks
  recurrence      text check (char_length(recurrence) <= 200), -- repeat rule, e.g. FREQ=WEEKLY;BYDAY=MO,WE
  spawned_next_id uuid references tasks(id) on delete set null, -- next instance created on completion
  sort_order      int not null default 0,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists tasks_due_idx on tasks(due_date) where parent_id is null;
create index if not exists tasks_status_idx on tasks(status);
create index if not exists tasks_goal_idx on tasks(goal_id);
create index if not exists tasks_parent_idx on tasks(parent_id);
create index if not exists tasks_completed_idx on tasks(completed_at);

-- ── Habits ──────────────────────────────────────────────────────────
create table if not exists habits (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  short_name      text,                                      -- label on small screens
  icon            text,
  color           text,
  days            smallint[],                                -- 0=Mon … 6=Sun; null = every day
  target_per_week smallint,                                  -- set for "N× per week" habits
  archived        boolean not null default false,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now()
);

create table if not exists habit_logs (
  id         uuid primary key default gen_random_uuid(),
  habit_id   uuid not null references habits(id) on delete cascade,
  date       date not null,
  created_at timestamptz not null default now(),
  unique (habit_id, date)
);
create index if not exists habit_logs_date_idx on habit_logs(date);

-- ── Numeric trackers (weight, sleep, mood…) ─────────────────────────
create table if not exists metrics (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  unit       text,
  sort_order int not null default 0,
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists metric_logs (
  id        uuid primary key default gen_random_uuid(),
  metric_id uuid not null references metrics(id) on delete cascade,
  date      date not null,
  value     numeric not null,
  unique (metric_id, date)
);

-- ── Growth / reflection ─────────────────────────────────────────────
create table if not exists journal_entries (
  id         uuid primary key default gen_random_uuid(),
  date       date not null unique,
  went_well  text,
  improve    text,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists weekly_reviews (
  id           uuid primary key default gen_random_uuid(),
  week_start   date not null unique,
  summary_json jsonb,
  reflection   text,
  created_at   timestamptz not null default now()
);

-- ── updated_at trigger ──────────────────────────────────────────────
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists tasks_updated_at on tasks;
create trigger tasks_updated_at before update on tasks for each row execute function set_updated_at();
drop trigger if exists goals_updated_at on goals;
create trigger goals_updated_at before update on goals for each row execute function set_updated_at();
drop trigger if exists journal_updated_at on journal_entries;
create trigger journal_updated_at before update on journal_entries for each row execute function set_updated_at();

-- ── Lock everything down (service role bypasses RLS) ────────────────
alter table goals            enable row level security;
alter table goal_milestones  enable row level security;
alter table tasks            enable row level security;
alter table habits           enable row level security;
alter table habit_logs       enable row level security;
alter table metrics          enable row level security;
alter table metric_logs      enable row level security;
alter table journal_entries  enable row level security;
alter table weekly_reviews   enable row level security;

-- ── Additions (safe to re-run) ──────────────────────────────────────
alter table goal_milestones add column if not exists done_at timestamptz;   -- drives the goal progress chart
create index if not exists tasks_tags_idx on tasks using gin(tags);

-- Upgrade: Google-style repeat rules (FREQ=…;BYDAY=…) replace the old daily/weekly/monthly values.
alter table tasks drop constraint if exists tasks_recurrence_check;
alter table tasks add constraint tasks_recurrence_check check (char_length(recurrence) <= 200);

-- ── Reminders and push notifications ─────────────────────────────
alter table tasks add column if not exists reminder_offset int check (reminder_offset between 0 and 10080); -- minutes before due time; null = none
alter table tasks add column if not exists reminded_at timestamptz;
create index if not exists tasks_reminder_idx on tasks(due_date) where reminder_offset is not null and reminded_at is null;

create table if not exists push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  label       text,               -- "iPhone · Safari"
  last_digest date,               -- morning summary already sent for this day
  created_at  timestamptz not null default now()
);
alter table push_subscriptions enable row level security;

-- Run reminders every minute with Supabase's scheduler (free plan included).
-- 1. Database → Extensions: enable pg_cron and pg_net.
-- 2. Replace the URL and secret below, then run these two lines on their own:
--
-- select cron.unschedule('tracker-reminders') where exists (select 1 from cron.job where jobname = 'tracker-reminders');
-- select cron.schedule('tracker-reminders', '* * * * *', $$
--   select net.http_get(
--     url := 'https://YOUR-APP.vercel.app/api/cron/reminders',
--     headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
--   ) $$);

-- ── Login throttling (server-side, survives serverless restarts) ──
create table if not exists login_attempts (
  key          text primary key,     -- "ip:<hash>" or "global"
  failures     int not null default 0,
  window_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table login_attempts enable row level security;

-- ── Public "book a slot" (landing page) ─────────────────────────────
-- Visitors book 30-minute slots. The client IP is kept so misuse can be
-- traced and rate-limited (per IP and globally, see lib/booking.ts).
create table if not exists bookings (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,                                  -- in APP_TIMEZONE
  start_min   int  not null check (start_min between 0 and 1439),
  end_min     int  not null check (end_min between 1 and 1440 and end_min > start_min),
  name        text not null check (char_length(name) <= 80),
  email       text not null check (char_length(email) <= 120),
  note        text check (char_length(note) <= 500),
  ip          text not null,
  ip_hash     text not null,
  user_agent  text,
  captcha_ref text not null unique,                           -- one booking per captcha solve
  status      text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at  timestamptz not null default now()
);
create unique index if not exists bookings_slot_uniq on bookings(date, start_min) where status = 'booked';
create index if not exists bookings_ip_idx on bookings(ip_hash, created_at);
create index if not exists bookings_created_idx on bookings(created_at);
alter table bookings enable row level security;

-- ── AI connectors (MCP + OAuth) ─────────────────────────────────────
-- Apps like Claude, ChatGPT or Gemini identify themselves with a Client ID
-- Metadata Document (an https client_id URL) or register themselves here,
-- then you approve them on /oauth/authorize. Registering is not approval:
-- approved_at is null until you press Allow, and unapproved rows are deleted
-- after a day. Codes and tokens are stored as SHA-256 hashes only.
create table if not exists oauth_clients (
  id                 text primary key,                 -- DCR: trk_client_<hex>; CIMD: the https metadata URL
  name               text not null,                    -- "Claude", "ChatGPT"…
  redirect_uris      text[] not null,
  secret_hash        text,                             -- only for apps that asked for a secret
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz
);
-- Added after the first version of this table; safe on an existing database.
alter table oauth_clients add column if not exists kind text not null default 'dcr';
alter table oauth_clients add column if not exists client_uri text;
alter table oauth_clients add column if not exists approved_at timestamptz;
alter table oauth_clients add column if not exists metadata_fetched_at timestamptz;
alter table oauth_clients add column if not exists metadata_expires_at timestamptz;
alter table oauth_clients drop constraint if exists oauth_clients_kind_check;
alter table oauth_clients add constraint oauth_clients_kind_check check (kind in ('dcr', 'cimd', 'manual'));
create index if not exists oauth_clients_pending_idx on oauth_clients(created_at) where approved_at is null;
alter table oauth_clients enable row level security;

create table if not exists oauth_codes (
  code_hash      text primary key,
  client_id      text not null references oauth_clients(id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,                        -- PKCE S256
  expires_at     timestamptz not null,
  created_at     timestamptz not null default now()
);
alter table oauth_codes enable row level security;

-- Deleting a client cascades to its tokens: that is what makes Disconnect
-- take effect on the app's next request.
create table if not exists oauth_tokens (
  token_hash text primary key,
  client_id  text not null references oauth_clients(id) on delete cascade,
  kind       text not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  revoked    boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists oauth_tokens_client_idx on oauth_tokens(client_id);
alter table oauth_tokens enable row level security;
-- A database that ran the first version of these tables has no approved_at:
-- an app that holds tokens was approved then, so mark it, or the daily
-- clean-up would remove it as never approved. Only ever touches such rows.
update oauth_clients c set approved_at = coalesce(c.last_used_at, c.created_at)
where c.approved_at is null and exists (select 1 from oauth_tokens t where t.client_id = c.id);

-- Every change an AI app makes, shown under Settings → AI connections.
create table if not exists agent_activity (
  id          uuid primary key default gen_random_uuid(),
  client_id   text,                                    -- kept after the app is removed
  client_name text not null,
  tool        text not null,
  summary     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists agent_activity_created_idx on agent_activity(created_at desc);
alter table agent_activity enable row level security;

-- Tracker design (same as supabase/migrations/20261208_tracker_design.sql): goal completion fields and the goal update log.
alter table goals add column if not exists started_at   date;
alter table goals add column if not exists completed_at timestamptz;
alter table goals add column if not exists reflection   text;

create table if not exists goal_updates (
  id         uuid primary key default gen_random_uuid(),
  goal_id    uuid not null references goals(id) on delete cascade,
  value      numeric not null,
  delta      numeric not null default 0,
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists goal_updates_goal_idx on goal_updates(goal_id, created_at desc);
alter table goal_updates enable row level security;

-- ── Paddle: Yearlong registrations (checkout on the landing page) ─────────
-- Filled by the webhook at /api/paddle/webhook. One row per Paddle subscription.
create table if not exists paddle_events (
  event_id    text primary key,                 -- evt_…: Paddle re-sends the same id on retries
  event_type  text not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
alter table paddle_events enable row level security;

create table if not exists registrations (
  id              uuid primary key default gen_random_uuid(),
  subscription_id text not null unique,          -- sub_…
  customer_id     text,                          -- ctm_…
  email           text,
  status          text,                          -- active, past_due, paused, canceled, trialing
  price_id        text,                          -- pri_…
  amount          text,                          -- last payment, lowest currency unit ("2027" = $20.27)
  currency        text,
  first_paid_at   timestamptz,
  last_paid_at    timestamptz,
  next_billed_at  timestamptz,
  scheduled_change text,                         -- e.g. "cancel" at the end of the year
  canceled_at     timestamptz,
  status_at       timestamptz,                   -- occurred_at of the event that set status (ignore older ones)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists registrations_customer_idx on registrations(customer_id);
alter table registrations enable row level security;

-- ── Yearlong customer accounts (email + password, separate from the owner login) ──
create table if not exists accounts (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique check (char_length(email) <= 254),  -- stored lowercased
  password_hash      text not null,                                            -- scrypt$N$r$p$salt$hash
  name               text check (char_length(name) <= 80),
  paddle_customer_id text unique,                                              -- ctm_…, set at first checkout
  email_verified_at  timestamptz,                                              -- not used yet
  created_at         timestamptz not null default now(),
  last_login_at      timestamptz
);
alter table accounts enable row level security;

alter table registrations add column if not exists account_id uuid references accounts(id) on delete set null;
create index if not exists registrations_account_idx on registrations(account_id);

-- ── Account emails: confirm address, reset password ─────────────────────
-- Bumped on password reset; sessions carry it, so older sessions stop working.
alter table accounts add column if not exists session_version int not null default 0;

create table if not exists account_tokens (
  token_hash  text primary key,                     -- sha256 of the emailed token; the token itself is never stored
  account_id  uuid not null references accounts(id) on delete cascade,
  purpose     text not null check (purpose in ('verify', 'reset')),
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists account_tokens_account_idx on account_tokens(account_id, purpose);
alter table account_tokens enable row level security;

-- ── Order confirmation email ──────────────────────────────────────────
-- Set when the "you're registered" email is claimed for sending, so it goes out once per subscription.
alter table registrations add column if not exists confirmation_sent_at timestamptz;
-- Payments from before this email existed don't get it later (for example on renewal).
update registrations set confirmation_sent_at = first_paid_at where confirmation_sent_at is null and first_paid_at is not null;
