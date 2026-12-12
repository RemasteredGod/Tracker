import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { setTimeZoneResolver } from "./dates";
import { SESSION_COOKIE, verifySessionToken } from "./session";
import { db, must } from "./supabase";

/**
 * Whose data this request reads and writes.
 *
 * Every row of tracker data carries a user_id. App code never filters by it
 * by hand: it asks udb() for a client that is already scoped to the current
 * user, which adds `user_id = me` to every read, update and delete and
 * stamps `user_id = me` on every insert. The database backs this up with
 * composite foreign keys and a trigger that refuses any change of owner
 * (supabase/migrations/20261211_multi_user.sql).
 *
 * Who "me" is comes from one of two places:
 *  - pages and server actions: requireUser() (or requireSession()) reads the
 *    cookies once per request and remembers the answer for that request;
 *  - route handlers, crons, the MCP server and the phone API: runAs(user, fn)
 *    sets it explicitly for everything fn awaits.
 * With neither, udb() throws, so a forgotten check fails closed.
 */

/** The owner's workspace: the APP_USER_ID login. Created by the multi-user migration. */
export const OWNER_ID = "00000000-0000-4000-8000-000000000001";
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export interface UserCtx {
  userId: string;
  isOwner: boolean;
  /** Shown in the app ("Good morning, Priya"). */
  name: string;
  email: string | null;
  timeZone: string;
}

/** Tables whose rows belong to one user. udb() refuses any other table. */
export type OwnedTable =
  | "goals" | "goal_milestones" | "goal_updates" | "tasks" | "habits" | "habit_logs" | "metrics" | "metric_logs"
  | "journal_entries" | "weekly_reviews" | "push_subscriptions" | "bookings" | "agent_activity"
  | "sync_ops" | "sync_tombstones";

/** Paddle statuses that open the app. Canceled and paused registrations don't; past_due keeps access during Paddle's retries. */
const ACCESS_STATUSES = new Set(["active", "trialing", "past_due"]);

// ── Context ─────────────────────────────────────────────────────────

const als = new AsyncLocalStorage<UserCtx>();
// One holder per request in pages and server actions (React scopes cache() to a request).
const requestHolder = cache((): { ctx: UserCtx | null } => ({ ctx: null }));

function holder(): { ctx: UserCtx | null } | null {
  try {
    return requestHolder();
  } catch {
    return null;
  }
}

export function currentUser(): UserCtx | null {
  return als.getStore() ?? holder()?.ctx ?? null;
}

/** Runs fn as `user`: udb() and appTimeZone() inside it see that user. */
export function runAs<T>(user: UserCtx, fn: () => T): T {
  return als.run(user, fn);
}

setTimeZoneResolver(() => currentUser()?.timeZone ?? null);

export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function ownerTimeZone(): string {
  const tz = process.env.APP_TIMEZONE?.trim();
  return validTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
}

export function ownerCtx(): UserCtx {
  return {
    userId: OWNER_ID,
    isOwner: true,
    name: process.env.APP_DISPLAY_NAME?.trim() || process.env.APP_USER_ID?.trim() || "there",
    email: null,
    timeZone: ownerTimeZone(),
  };
}

interface AccountRow {
  id: string;
  email: string;
  name: string | null;
  timezone: string | null;
  is_owner: boolean;
}

function ctxFromAccount(a: AccountRow): UserCtx {
  if (a.is_owner) return ownerCtx();
  return {
    userId: a.id,
    isOwner: false,
    name: a.name?.trim().split(/\s+/)[0] || a.email.split("@")[0],
    email: a.email,
    timeZone: validTimeZone(a.timezone) ? a.timezone : DEFAULT_TIMEZONE,
  };
}

/** True when this account may use the app: the owner, or a paid registration that isn't canceled or paused. */
export async function hasAccess(accountId: string): Promise<boolean> {
  if (accountId === OWNER_ID) return true;
  const rows = must<{ status: string | null }[]>(
    await db()
      .from("registrations")
      .select("status")
      .eq("account_id", accountId)
      .not("first_paid_at", "is", null)
      .abortSignal(new AbortController().signal),
  );
  return rows.some((r) => r.status === null || ACCESS_STATUSES.has(r.status));
}

/** The context for an account id, or null when it doesn't exist or has no access. For crons, MCP tokens and the like. */
export async function ctxForAccount(accountId: string): Promise<UserCtx | null> {
  if (accountId === OWNER_ID) return ownerCtx();
  const rows = must<AccountRow[]>(await db().from("accounts").select("id,email,name,timezone,is_owner").eq("id", accountId).limit(1));
  if (!rows[0] || !(await hasAccess(accountId))) return null;
  return ctxFromAccount(rows[0]);
}

export type Resolved =
  | { kind: "user"; ctx: UserCtx }
  | { kind: "unpaid" }        // a customer is signed in but has no active registration
  | { kind: "signed-out" };

/** Reads the cookies once per request: the owner's session first, then a customer session with an active registration. */
const resolveRequest = cache(async (): Promise<Resolved> => {
  const store = await cookies();
  if (await verifySessionToken(store.get(SESSION_COOKIE)?.value)) return { kind: "user", ctx: ownerCtx() };
  // Imported lazily: accounts.ts pulls in next/headers helpers this module doesn't need for the owner.
  const { accountClaims, accountForClaims } = await import("./accounts");
  const claims = await accountClaims();
  if (!claims) return { kind: "signed-out" };
  // The account row and its registration are independent reads: ask for both at once.
  const access = hasAccess(claims.id);
  access.catch(() => {}); // only awaited below once the account is known to be valid
  const account = await accountForClaims(claims).catch(() => null); // never the owner's row (lib/accounts.ts filters is_owner)
  if (!account) return { kind: "signed-out" };
  if (!(await access)) return { kind: "unpaid" };
  return { kind: "user", ctx: ctxFromAccount({ ...account, is_owner: false }) };
});

/** The signed-in user who may use the app, or null. Also makes udb() work for the rest of this request. */
export async function resolveUser(): Promise<Resolved> {
  const r = await resolveRequest();
  const h = holder();
  if (h && r.kind === "user") h.ctx = r.ctx;
  return r;
}

// ── The scoped client ───────────────────────────────────────────────

type Builder = ReturnType<SupabaseClient["from"]>;
type Scoped = Pick<Builder, "select" | "insert" | "upsert" | "update" | "delete">;
type Row = Record<string, unknown>;

function stamp(values: Row | Row[], userId: string): Row | Row[] {
  return Array.isArray(values) ? values.map((v) => ({ ...v, user_id: userId })) : { ...values, user_id: userId };
}

function withoutOwner(values: Row): Row {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user_id, ...rest } = values;
  return rest;
}

/** A client that can only see and change `userId`'s rows. */
export function scopedDb(userId: string): { from(table: OwnedTable): Scoped } {
  if (!userId) throw new Error("scopedDb needs a user id");
  return {
    from(table: OwnedTable): Scoped {
      const q = db().from(table);
      return {
        select: ((columns?: string, options?: object) => q.select(columns, options).eq("user_id", userId)) as Scoped["select"],
        insert: ((values: Row | Row[], options?: object) => q.insert(stamp(values, userId), options)) as Scoped["insert"],
        upsert: ((values: Row | Row[], options?: object) => q.upsert(stamp(values, userId), options)) as Scoped["upsert"],
        update: ((values: Row, options?: object) => q.update(withoutOwner(values), options).eq("user_id", userId)) as Scoped["update"],
        delete: ((options?: object) => q.delete(options).eq("user_id", userId)) as Scoped["delete"],
      };
    },
  };
}

/** The current user's scoped client. Throws when no user was resolved for this request. */
export function udb(): { from(table: OwnedTable): Scoped } {
  const user = currentUser();
  if (!user) throw new Error("No signed-in user for this request (call requireSession() or runAs() first).");
  return scopedDb(user.userId);
}

/** The current user's id. Throws like udb() when there is none. */
export function me(): UserCtx {
  const user = currentUser();
  if (!user) throw new Error("No signed-in user for this request.");
  return user;
}

/**
 * Route handlers: makes `user` current for the rest of this handler and
 * everything it awaits. Call it synchronously in the handler itself, after
 * the credentials were checked (a call inside an awaited helper wouldn't
 * reach back out to the handler).
 */
export function enterAs(user: UserCtx): void {
  als.enterWith(user);
}

/** The owner's rows, for the public day and booking page (/today), which always shows the owner's day. */
export const ownerDb = () => scopedDb(OWNER_ID);
