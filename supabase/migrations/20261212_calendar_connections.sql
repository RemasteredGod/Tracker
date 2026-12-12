-- Yearlong calendar connections: each customer links their own calendars, read-only.
--
-- Run once in the Supabase SQL editor, after 20261211_multi_user.sql. Safe to run again.
-- Nothing in the app uses this table until CALENDAR_CONNECT_ENABLED=true.
--
-- Tokens and secret iCal links are stored encrypted by the app (AES-256-GCM, key CALENDAR_TOKEN_KEY),
-- never in the clear. The app reads this table with the service role and always filters by user_id.
-- Row Level Security is a second lock: the public (anon) and signed-in (authenticated) database roles
-- can never read the encrypted columns, and can only see and delete their own rows' safe columns.

begin;

create table if not exists calendar_connections (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references accounts(id) on delete cascade,
  provider           text not null check (provider in ('google', 'microsoft', 'ics')),
  -- The provider account (Google or Microsoft address). Null for iCal links.
  account_email      text check (account_email is null or char_length(account_email) <= 320),
  -- A name the customer sees in Settings (an iCal link's own name, or what they typed).
  label              text check (label is null or char_length(label) <= 120),
  access_token_enc   text,
  refresh_token_enc  text,
  token_expires_at   timestamptz,
  scope              text,
  -- The secret iCal link, encrypted, and a keyed fingerprint of it so the same link is not added twice.
  ics_url_enc        text,
  ics_url_hash       text,
  status             text not null default 'active' check (status in ('active', 'needs_reconnect', 'error')),
  last_synced_at     timestamptz,
  last_error         text check (last_error is null or char_length(last_error) <= 300),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- An OAuth connection has a refresh token or an access token; an iCal link has its link.
  constraint calendar_connections_shape check (
    (provider = 'ics' and ics_url_enc is not null)
    or (provider in ('google', 'microsoft') and (refresh_token_enc is not null or access_token_enc is not null))
  )
);

create index if not exists calendar_connections_user_idx on calendar_connections(user_id);
-- One connection per provider account per customer; one row per distinct iCal link per customer.
create unique index if not exists calendar_connections_account_uniq
  on calendar_connections(user_id, provider, lower(account_email)) where provider <> 'ics';
create unique index if not exists calendar_connections_ics_uniq
  on calendar_connections(user_id, ics_url_hash) where provider = 'ics';

-- A row never changes owner (same trigger as the other tables, from 20261211_multi_user.sql).
drop trigger if exists calendar_connections_owner_guard on calendar_connections;
create trigger calendar_connections_owner_guard before update on calendar_connections
  for each row execute function forbid_owner_change();

alter table calendar_connections enable row level security;

-- The database roles used by the public API keys get nothing by default ...
revoke all on calendar_connections from anon, authenticated;
-- ... except, for signed-in database users (auth.uid()), the harmless columns of their own rows,
-- and deleting their own rows. The encrypted columns are never granted.
grant select (id, user_id, provider, account_email, label, status, last_synced_at, last_error, created_at)
  on calendar_connections to authenticated;
grant delete on calendar_connections to authenticated;

drop policy if exists calendar_connections_select_own on calendar_connections;
create policy calendar_connections_select_own on calendar_connections
  for select to authenticated using (user_id = auth.uid());
drop policy if exists calendar_connections_delete_own on calendar_connections;
create policy calendar_connections_delete_own on calendar_connections
  for delete to authenticated using (user_id = auth.uid());

-- ── Google write side: the "Yearlong" calendar ───────────────────────────────
-- With the scope calendar.app.created Yearlong creates one calendar named "Yearlong" in the customer's
-- Google account and writes only there. Its id is kept here; push_error is the last failed write.
alter table calendar_connections add column if not exists yearlong_calendar_id text;
alter table calendar_connections add column if not exists push_error text
  check (push_error is null or char_length(push_error) <= 300);

-- One row per Yearlong item written to the Yearlong calendar: which Google event it is, and a hash of what
-- was last written, so each sync only sends what changed and a retried write never makes a duplicate.
-- item_key is "task:<id>", "booking:<id>" or "goal:<id>". Removed with the connection (Disconnect).
create table if not exists calendar_event_links (
  connection_id    uuid not null references calendar_connections(id) on delete cascade,
  user_id          uuid not null references accounts(id) on delete cascade,
  item_key         text not null check (char_length(item_key) <= 80),
  google_event_id  text not null check (char_length(google_event_id) <= 1024),
  content_hash     text not null,
  synced_at        timestamptz not null default now(),
  primary key (connection_id, item_key)
);
create index if not exists calendar_event_links_user_idx on calendar_event_links(user_id);

drop trigger if exists calendar_event_links_owner_guard on calendar_event_links;
create trigger calendar_event_links_owner_guard before update on calendar_event_links
  for each row execute function forbid_owner_change();

alter table calendar_event_links enable row level security;
revoke all on calendar_event_links from anon, authenticated;
grant select on calendar_event_links to authenticated;
drop policy if exists calendar_event_links_select_own on calendar_event_links;
create policy calendar_event_links_select_own on calendar_event_links
  for select to authenticated using (user_id = auth.uid());

commit;
