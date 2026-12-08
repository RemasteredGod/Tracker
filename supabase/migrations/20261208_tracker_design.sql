-- Tracker design: goal completion fields, goal update log. Safe to re-run.
-- NOT applied automatically. Paste into the Supabase SQL Editor and run.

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
