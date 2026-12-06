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
