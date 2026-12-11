-- Yearlong multi-user: every row of tracker data belongs to one account.
--
-- Run once in the Supabase SQL editor, after schema.sql and the earlier
-- migrations. Safe to run again. Existing data becomes the owner's: the owner
-- (the APP_USER_ID login) gets a fixed account row that nobody can sign in to.
--
-- Isolation is enforced twice:
--  * the app scopes every query to the signed-in account (lib/tenant.ts);
--  * here, composite foreign keys make it impossible for a row to point at
--    another account's goal, habit, task or metric, and a trigger refuses any
--    change of a row's owner (so an upsert that collides with another
--    account's id fails instead of taking the row over).

begin;

-- Adds a constraint unless one of that name already exists on the table (keeps re-runs safe).
create or replace function pg_temp.add_constraint(tbl text, cname text, def text) returns void language plpgsql as $$
begin
  if not exists (select 1 from pg_constraint where conname = cname and conrelid = tbl::regclass) then
    execute format('alter table %I add constraint %I %s', tbl, cname, def);
  end if;
end $$;

-- ── "You're registered" email: sent once per subscription (also in schema.sql) ──
alter table registrations add column if not exists confirmation_sent_at timestamptz;
-- Payments from before that email existed don't get it later (for example on renewal).
update registrations set confirmation_sent_at = first_paid_at where confirmation_sent_at is null and first_paid_at is not null;

-- ── Accounts: the owner's workspace, per-user time zone ───────────────
alter table accounts add column if not exists is_owner boolean not null default false;
alter table accounts add column if not exists timezone text check (timezone is null or char_length(timezone) <= 64);
create unique index if not exists accounts_one_owner on accounts(is_owner) where is_owner;

insert into accounts (id, email, password_hash, name, is_owner, email_verified_at)
values ('00000000-0000-4000-8000-000000000001', 'owner@yearlong.invalid', '!', null, true, now())
on conflict (id) do nothing;

-- ── user_id on every table of tracker data ─────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'goals','goal_milestones','goal_updates','tasks','habits','habit_logs','metrics','metric_logs',
    'journal_entries','weekly_reviews','push_subscriptions','bookings','agent_activity','sync_ops','sync_tombstones'
  ] loop
    execute format('alter table %I add column if not exists user_id uuid', t);
    execute format('update %I set user_id = %L where user_id is null', t, '00000000-0000-4000-8000-000000000001');
    execute format('alter table %I alter column user_id set not null', t);
    -- Deleted-row markers outlive their account for a while (an account's deletion writes them), so no FK there.
    if t <> 'sync_tombstones' then
      perform pg_temp.add_constraint(t, t || '_user_fk', 'foreign key (user_id) references accounts(id) on delete cascade');
    end if;
    execute format('create index if not exists %I on %I(user_id)', t || '_user_idx', t);
  end loop;
end $$;

-- ── Rows can only point at rows of the same account ───────────────────
do $$
declare t text;
begin
  foreach t in array array['goals','tasks','habits','metrics'] loop
    perform pg_temp.add_constraint(t, t || '_id_user_key', 'unique (id, user_id)');
  end loop;
end $$;

select pg_temp.add_constraint('goal_milestones', 'goal_milestones_goal_same_user', 'foreign key (goal_id, user_id) references goals(id, user_id) on delete cascade');
select pg_temp.add_constraint('goal_updates', 'goal_updates_goal_same_user', 'foreign key (goal_id, user_id) references goals(id, user_id) on delete cascade');
select pg_temp.add_constraint('habit_logs', 'habit_logs_habit_same_user', 'foreign key (habit_id, user_id) references habits(id, user_id) on delete cascade');
select pg_temp.add_constraint('metric_logs', 'metric_logs_metric_same_user', 'foreign key (metric_id, user_id) references metrics(id, user_id) on delete cascade');
select pg_temp.add_constraint('tasks', 'tasks_goal_same_user', 'foreign key (goal_id, user_id) references goals(id, user_id) on delete set null (goal_id)');
select pg_temp.add_constraint('tasks', 'tasks_parent_same_user', 'foreign key (parent_id, user_id) references tasks(id, user_id) on delete cascade');
select pg_temp.add_constraint('tasks', 'tasks_spawned_same_user', 'foreign key (spawned_next_id, user_id) references tasks(id, user_id) on delete set null (spawned_next_id)');

-- ── One-per-day rows become one per account per day ───────────────────
alter table journal_entries drop constraint if exists journal_entries_date_key;
select pg_temp.add_constraint('journal_entries', 'journal_entries_user_date_key', 'unique (user_id, date)');
alter table weekly_reviews drop constraint if exists weekly_reviews_week_start_key;
select pg_temp.add_constraint('weekly_reviews', 'weekly_reviews_user_week_key', 'unique (user_id, week_start)');
drop index if exists bookings_slot_uniq;
create unique index if not exists bookings_user_slot_uniq on bookings(user_id, date, start_min) where status = 'booked';

-- ── A row never changes owner ─────────────────────────────────────────
create or replace function forbid_owner_change() returns trigger language plpgsql as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot change' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'goals','goal_milestones','goal_updates','tasks','habits','habit_logs','metrics','metric_logs',
    'journal_entries','weekly_reviews','push_subscriptions','bookings','agent_activity','sync_ops','sync_tombstones'
  ] loop
    execute format('drop trigger if exists %I on %I', t || '_owner_fixed', t);
    execute format('create trigger %I before update on %I for each row execute function forbid_owner_change()', t || '_owner_fixed', t);
  end loop;
end $$;

-- Deleted-row markers for the phone app carry their owner too.
create or replace function record_tombstone() returns trigger language plpgsql as $$
begin
  insert into sync_tombstones(table_name, row_id, deleted_at, user_id) values (tg_table_name, old.id, now(), old.user_id)
  on conflict (table_name, row_id) do update set deleted_at = excluded.deleted_at;
  return old;
end $$;

-- ── AI connectors: one approval per account ───────────────────────────
-- oauth_clients stays a shared registry: Claude's or ChatGPT's client id is the
-- same for every account that connects it. Who approved it, and whose data its
-- tokens open, lives in oauth_grants. Disconnect deletes the grant, and its
-- tokens go with it.
create table if not exists oauth_grants (
  user_id      uuid not null references accounts(id) on delete cascade,
  client_id    text not null references oauth_clients(id) on delete cascade,
  approved_at  timestamptz not null default now(),
  last_used_at timestamptz,
  primary key (user_id, client_id)
);
create index if not exists oauth_grants_client_idx on oauth_grants(client_id);
alter table oauth_grants enable row level security;

-- "Add an app manually" clients belong to the account that added them.
alter table oauth_clients add column if not exists owner_user_id uuid references accounts(id) on delete cascade;
update oauth_clients set owner_user_id = '00000000-0000-4000-8000-000000000001' where kind = 'manual' and owner_user_id is null;

-- Everything approved so far was approved by the owner.
insert into oauth_grants (user_id, client_id, approved_at, last_used_at)
select '00000000-0000-4000-8000-000000000001', id, approved_at, last_used_at from oauth_clients where approved_at is not null
on conflict do nothing;

alter table oauth_codes add column if not exists user_id uuid references accounts(id) on delete cascade;
delete from oauth_codes where user_id is null;            -- 10-minute codes: dropping them only means one more Allow
alter table oauth_codes alter column user_id set not null;

alter table oauth_tokens add column if not exists user_id uuid;
update oauth_tokens set user_id = '00000000-0000-4000-8000-000000000001' where user_id is null;
delete from oauth_tokens t where not exists (select 1 from oauth_grants g where g.user_id = t.user_id and g.client_id = t.client_id);
alter table oauth_tokens alter column user_id set not null;
select pg_temp.add_constraint('oauth_tokens', 'oauth_tokens_grant_fk', 'foreign key (user_id, client_id) references oauth_grants(user_id, client_id) on delete cascade');

commit;
