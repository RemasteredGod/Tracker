-- Offline sync: every synced table gets updated_at (with trigger) and an index on it, and deletes leave a tombstone.
-- Safe to re-run. NOT applied automatically: paste into the Supabase SQL Editor and run.
-- Needed by GET/POST /api/mobile/sync.

-- 1. updated_at on every table the phone syncs (tasks and goals already have it).
alter table habits          add column if not exists updated_at timestamptz not null default now();
alter table habit_logs      add column if not exists updated_at timestamptz not null default now();
alter table goal_milestones add column if not exists updated_at timestamptz not null default now();
alter table goal_updates    add column if not exists updated_at timestamptz not null default now();
alter table weekly_reviews  add column if not exists updated_at timestamptz not null default now();
alter table tasks           add column if not exists updated_at timestamptz not null default now();
alter table goals           add column if not exists updated_at timestamptz not null default now();

-- 2. one trigger function (set_updated_at exists in schema.sql; redefined here so this file stands alone).
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['tasks','habits','habit_logs','goals','goal_milestones','goal_updates','weekly_reviews'] loop
    execute format('drop trigger if exists %I on %I', t || '_updated_at', t);
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated_at', t);
    execute format('create index if not exists %I on %I(updated_at)', t || '_updated_idx', t);
  end loop;
end $$;

-- 3. tombstones: a delete (from the phone, web, or MCP) is recorded so the phone can remove the row on its next sync.
create table if not exists sync_tombstones (
  table_name text        not null,
  row_id     uuid        not null,
  deleted_at timestamptz not null default now(),
  primary key (table_name, row_id)
);
create index if not exists sync_tombstones_deleted_idx on sync_tombstones(deleted_at);
alter table sync_tombstones enable row level security;

create or replace function record_tombstone() returns trigger language plpgsql as $$
begin
  insert into sync_tombstones(table_name, row_id, deleted_at) values (tg_table_name, old.id, now())
  on conflict (table_name, row_id) do update set deleted_at = excluded.deleted_at;
  return old;
end $$;

do $$
declare t text;
begin
  foreach t in array array['tasks','habits','habit_logs','goals','goal_milestones','goal_updates','weekly_reviews'] loop
    execute format('drop trigger if exists %I on %I', t || '_tombstone', t);
    execute format('create trigger %I after delete on %I for each row execute function record_tombstone()', t || '_tombstone', t);
  end loop;
end $$;

-- 4. a row recreated with the same id (phone re-insert after an undo) must not stay tombstoned.
create or replace function clear_tombstone() returns trigger language plpgsql as $$
begin
  delete from sync_tombstones where table_name = tg_table_name and row_id = new.id;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['tasks','habits','habit_logs','goals','goal_milestones','goal_updates','weekly_reviews'] loop
    execute format('drop trigger if exists %I on %I', t || '_untombstone', t);
    execute format('create trigger %I after insert on %I for each row execute function clear_tombstone()', t || '_untombstone', t);
  end loop;
end $$;

-- 5. one-time idempotency log for pushed operations (op_id from the phone's outbox).
create table if not exists sync_ops (
  op_id      text primary key,
  result     jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists sync_ops_created_idx on sync_ops(created_at);
alter table sync_ops enable row level security;
-- Optional clean-up: delete from sync_ops where created_at < now() - interval '30 days';
