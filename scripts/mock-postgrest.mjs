#!/usr/bin/env node
/*
 * A tiny in-memory stand-in for Supabase's PostgREST, for local testing only.
 *
 * It speaks the subset of the protocol this app uses (select with embedded
 * resources, eq/neq/lt/lte/gt/gte/is/in/cs/ilike/or filters, order, limit,
 * insert, upsert, patch, delete, exact counts and single-object responses) so
 * `scripts/oauth-mcp-smoke.mjs` can run the whole OAuth and MCP round trip
 * without touching a real database.
 *
 *   node scripts/mock-postgrest.mjs [--port 54330]
 *
 * Then point the dev server at it:
 *   SUPABASE_URL=http://127.0.0.1:54330 SUPABASE_SERVICE_ROLE_KEY=test npm run dev
 *
 * Nothing is persisted and nothing listens on a public interface.
 */
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]) || 54330;

/** Primary keys, so upsert and single-row semantics work. */
const PRIMARY_KEY = {
  oauth_clients: "id",
  oauth_codes: "code_hash",
  oauth_tokens: "token_hash",
  login_attempts: "key",
  agent_activity: "id",
  tasks: "id",
  habits: "id",
  habit_logs: "habit_id,date",
  goals: "id",
  goal_milestones: "id",
  journal_entries: "user_id,date",
  weekly_reviews: "user_id,week_start",
  oauth_grants: "user_id,client_id",
  metrics: "id",
  metric_logs: "metric_id,date",
  push_subscriptions: "id",
  bookings: "id",
  paddle_events: "event_id",
  registrations: "subscription_id",
  accounts: "email",
  account_tokens: "token_hash",
};

/** Foreign keys used by embedded selects, e.g. oauth_tokens(oauth_clients(name)). */
const EMBEDS = {
  oauth_tokens: { oauth_clients: ["client_id", "id"] },
  oauth_codes: { oauth_clients: ["client_id", "id"] },
  tasks: { goals: ["goal_id", "id"] },
  oauth_grants: { oauth_clients: ["client_id", "id"] },
};

/** `on delete cascade` in schema.sql: deleting a client takes its codes and tokens with it. */
const CASCADES = {
  oauth_clients: [
    ["oauth_tokens", "client_id", "id"],
    ["oauth_codes", "client_id", "id"],
    ["oauth_grants", "client_id", "id"],
  ],
};
/** Cascades on a two-column key: deleting a grant takes that account's tokens for that app. */
const COMPOSITE_CASCADES = {
  oauth_grants: [["oauth_tokens", ["user_id", "client_id"]]],
};
/** Tables whose rows belong to one account: a row never changes owner (trigger forbid_owner_change). */
const OWNED = new Set(["goals", "goal_milestones", "goal_updates", "tasks", "habits", "habit_logs", "metrics", "metric_logs",
  "journal_entries", "weekly_reviews", "push_subscriptions", "bookings", "agent_activity", "sync_ops", "sync_tombstones"]);
const ownerChange = (table, row, patch) => OWNED.has(table) && "user_id" in patch && patch.user_id !== row.user_id;
const OWNER_ERROR = { code: "42501", message: "user_id cannot change", details: null, hint: null };

/** Column defaults, matching supabase/schema.sql closely enough to exercise the app. */
const DEFAULTS = {
  oauth_clients: () => ({ secret_hash: null, kind: "dcr", client_uri: null, approved_at: null, metadata_fetched_at: null, metadata_expires_at: null, created_at: now(), last_used_at: null }),
  oauth_codes: () => ({ created_at: now() }),
  oauth_tokens: () => ({ revoked: false, created_at: now() }),
  login_attempts: () => ({ failures: 0, window_start: now(), locked_until: null }),
  agent_activity: () => ({ id: randomUUID(), client_id: null, created_at: now() }),
  tasks: () => ({
    id: randomUUID(), parent_id: null, notes: null, due_date: null, due_time: null, priority: "med", status: "todo",
    tags: [], goal_id: null, recurrence: null, sort_order: 0, completed_at: null, spawned_next_id: null,
    reminder_offset: null, reminded_at: null, created_at: now(), updated_at: now(),
  }),
  habit_logs: () => ({ created_at: now() }),
  journal_entries: () => ({ went_well: null, improve: null, notes: null, created_at: now(), updated_at: now() }),
  metrics: () => ({ id: randomUUID(), unit: null, archived: false, created_at: now() }),
  metric_logs: () => ({ created_at: now() }),
  oauth_grants: () => ({ approved_at: now(), last_used_at: null }),
  accounts: () => ({ id: randomUUID(), is_owner: false, timezone: null, name: null, paddle_customer_id: null, email_verified_at: null, session_version: 0, created_at: now(), last_login_at: null }),
  account_tokens: () => ({ used_at: null, created_at: now() }),
};

const now = () => new Date().toISOString();
const tables = new Map();
const rowsOf = (t) => {
  if (!tables.has(t)) tables.set(t, []);
  return tables.get(t);
};
const keyOf = (table, row) => (PRIMARY_KEY[table] ?? "id").split(",").map((c) => String(row[c])).join("\u0000");

// ── Filter parsing ──────────────────────────────────────────────────
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

/** Splits on commas that are outside quotes and parentheses. */
function splitTop(input) {
  const out = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === "\\") {
        current += c + (input[++i] ?? "");
        continue;
      }
      if (c === '"') quoted = false;
      current += c;
      continue;
    }
    if (c === '"') {
      quoted = true;
      current += c;
      continue;
    }
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += c;
  }
  if (current) out.push(current);
  return out;
}

function unquote(value) {
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    return value.slice(1, -1).replace(/\\(.)/g, "$1");
  }
  return value;
}

function coerce(raw) {
  const v = unquote(raw);
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

/** `column.op.value` (as used inside or=(...)), or [column, "op.value"] from a query param. */
function parseCondition(text) {
  const first = text.indexOf(".");
  const column = text.slice(0, first);
  return { column, ...parseOp(text.slice(first + 1)) };
}

function parseOp(text) {
  const at = text.indexOf(".");
  const op = at === -1 ? text : text.slice(0, at);
  const value = at === -1 ? "" : text.slice(at + 1);
  return { op, value };
}

const likeToRegex = (pattern) =>
  new RegExp(
    `^${unquote(pattern)
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/%/g, ".*")
      .replace(/_/g, ".")}$`,
    "i",
  );

function matches(row, cond) {
  if (cond.or) return cond.or.some((c) => matches(row, c));
  if (cond.op === "not") return !matches(row, { column: cond.column, ...parseOp(cond.value) });
  const actual = row[cond.column];
  const expected = coerce(cond.value);
  switch (cond.op) {
    case "eq":
      return String(actual) === String(expected);
    case "neq":
      return String(actual) !== String(expected);
    case "is":
      return expected === null ? actual === null || actual === undefined : actual === expected;
    case "lt":
      return actual !== null && actual !== undefined && String(actual) < String(expected);
    case "lte":
      return actual !== null && actual !== undefined && String(actual) <= String(expected);
    case "gt":
      return actual !== null && actual !== undefined && String(actual) > String(expected);
    case "gte":
      return actual !== null && actual !== undefined && String(actual) >= String(expected);
    case "in": {
      const list = splitTop(cond.value.replace(/^\(|\)$/g, "")).map(coerce).map(String);
      return list.includes(String(actual));
    }
    case "cs": {
      const wanted = splitTop(cond.value.replace(/^\{|\}$/g, "")).map(coerce).map(String);
      const have = Array.isArray(actual) ? actual.map(String) : [];
      return wanted.every((w) => have.includes(w));
    }
    case "ilike":
    case "like":
      return typeof actual === "string" && likeToRegex(cond.value).test(actual);
    default:
      throw new Error(`mock-postgrest: unsupported operator "${cond.op}"`);
  }
}

function conditionsFrom(params) {
  const conds = [];
  for (const [key, value] of params) {
    if (RESERVED.has(key)) continue;
    if (key === "or") {
      conds.push({ or: splitTop(value.replace(/^\(|\)$/g, "")).map(parseCondition) });
      continue;
    }
    conds.push({ column: key, ...parseOp(value) });
  }
  return conds;
}

function applyOrder(rows, order) {
  if (!order) return rows;
  const keys = splitTop(order).map((part) => {
    const [column, ...rest] = part.split(".");
    return { column, desc: rest.includes("desc"), nullsFirst: rest.includes("nullsfirst") };
  });
  return [...rows].sort((a, b) => {
    for (const k of keys) {
      const av = a[k.column];
      const bv = b[k.column];
      const aNull = av === null || av === undefined;
      const bNull = bv === null || bv === undefined;
      if (aNull || bNull) {
        if (aNull && bNull) continue;
        return (aNull ? 1 : -1) * (k.nullsFirst ? -1 : 1);
      }
      if (av === bv) continue;
      const cmp = av < bv ? -1 : 1;
      return k.desc ? -cmp : cmp;
    }
    return 0;
  });
}

function project(table, rows, select) {
  if (!select || select === "*") return rows.map((r) => ({ ...r }));
  const parts = splitTop(select).map((s) => s.trim());
  return rows.map((row) => {
    const out = {};
    for (const part of parts) {
      const embed = part.match(/^([\w]+)\((.*)\)$/);
      if (embed) {
        const [, child, inner] = embed;
        const fk = EMBEDS[table]?.[child];
        if (!fk) throw new Error(`mock-postgrest: no embed ${table} → ${child}`);
        const [localColumn, remoteColumn] = fk;
        const found = rowsOf(child).find((r) => String(r[remoteColumn]) === String(row[localColumn]));
        out[child] = found ? project(child, [found], inner)[0] : null;
        continue;
      }
      if (part === "*") Object.assign(out, row);
      else out[part] = row[part] ?? null;
    }
    return out;
  });
}

// ── Request handling ────────────────────────────────────────────────
function respond(res, status, body, extra = {}) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    ...extra,
  });
  res.end(payload);
}

function single(res, rows, status) {
  if (rows.length !== 1) {
    return respond(res, 406, {
      code: "PGRST116",
      details: `Results contain ${rows.length} rows, application/vnd.pgrst.object+json requires 1 row`,
      hint: null,
      message: "JSON object requested, multiple (or no) rows returned",
    });
  }
  return respond(res, status, rows[0]);
}

function finish(res, rows, { wantsSingle, status = 200, count = null }) {
  const extra = count === null ? {} : { "Content-Range": `0-${Math.max(0, rows.length - 1)}/${count}` };
  if (wantsSingle) return single(res, rows, status);
  const payload = JSON.stringify(rows);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    ...extra,
  });
  res.end(payload);
}

const server = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    try {
      handle(req, res, Buffer.concat(chunks).toString("utf8"));
    } catch (e) {
      respond(res, 400, { code: "MOCK", message: String(e?.message ?? e), details: null, hint: null });
    }
  });
});

let requestCount = 0;
function handle(req, res, raw) {
  if (req.url === "/__stats") return respond(res, 200, { requests: requestCount });
  requestCount++;
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/__reset") {
    tables.clear();
    return respond(res, 200, { ok: true });
  }
  if (url.pathname === "/__dump") {
    return respond(res, 200, Object.fromEntries([...tables].map(([k, v]) => [k, v])));
  }
  const match = url.pathname.match(/^\/rest\/v1\/([\w]+)$/);
  if (!match) return respond(res, 404, { code: "404", message: "Not found", details: null, hint: null });
  const table = match[1];

  const prefer = req.headers["prefer"] ?? "";
  const accept = req.headers["accept"] ?? "";
  const wantsSingle = accept.includes("application/vnd.pgrst.object+json");
  const wantsCount = /count=exact/.test(prefer);
  const select = url.searchParams.get("select");
  const conds = conditionsFrom(url.searchParams);
  const all = rowsOf(table);
  const hit = (row) => conds.every((c) => matches(row, c));

  if (req.method === "GET" || req.method === "HEAD") {
    let rows = all.filter(hit);
    const count = wantsCount ? rows.length : null;
    rows = applyOrder(rows, url.searchParams.get("order"));
    const limit = Number(url.searchParams.get("limit") ?? 0);
    if (limit) rows = rows.slice(0, limit);
    const shaped = project(table, rows, select);
    if (req.method === "HEAD") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        ...(count === null ? {} : { "Content-Range": `0-${Math.max(0, shaped.length - 1)}/${count}` }),
      });
      return res.end();
    }
    return finish(res, shaped, { wantsSingle, count });
  }

  if (req.method === "POST") {
    const body = raw ? JSON.parse(raw) : [];
    const incoming = Array.isArray(body) ? body : [body];
    const merge = /resolution=merge-duplicates/.test(prefer);
    const ignore = /resolution=ignore-duplicates/.test(prefer);
    const written = [];
    for (const item of incoming) {
      const row = { ...(DEFAULTS[table]?.() ?? {}), ...item };
      const existing = all.find((r) => keyOf(table, r) === keyOf(table, row));
      if (existing) {
        if (ignore) {
          written.push(existing);
          continue;
        }
        if (merge) {
          if (ownerChange(table, existing, item)) return respond(res, 403, OWNER_ERROR);
          Object.assign(existing, item);
          written.push(existing);
          continue;
        }
        return respond(res, 409, {
          code: "23505",
          message: `duplicate key value violates unique constraint "${table}_pkey"`,
          details: null,
          hint: null,
        });
      }
      all.push(row);
      written.push(row);
    }
    return finish(res, project(table, written, select), { wantsSingle, status: 201 });
  }

  if (req.method === "PATCH") {
    const patch = JSON.parse(raw || "{}");
    const touched = all.filter(hit);
    if (touched.some((row) => ownerChange(table, row, patch))) return respond(res, 403, OWNER_ERROR);
    for (const row of touched) Object.assign(row, patch);
    return finish(res, project(table, touched, select), { wantsSingle });
  }

  if (req.method === "DELETE") {
    const gone = all.filter(hit);
    tables.set(table, all.filter((r) => !gone.includes(r)));
    for (const [child, childColumn, parentColumn] of CASCADES[table] ?? []) {
      const parents = new Set(gone.map((r) => String(r[parentColumn])));
      tables.set(child, rowsOf(child).filter((r) => !parents.has(String(r[childColumn]))));
    }
    for (const [child, cols] of COMPOSITE_CASCADES[table] ?? []) {
      const key = (r) => cols.map((c) => String(r[c])).join("\u0000");
      const parents = new Set(gone.map(key));
      tables.set(child, rowsOf(child).filter((r) => !parents.has(key(r))));
    }
    return finish(res, project(table, gone, select), { wantsSingle });
  }

  return respond(res, 405, { code: "405", message: "Method not allowed", details: null, hint: null });
}

server.listen(port, "127.0.0.1", () => {
  console.log(`mock-postgrest listening on http://127.0.0.1:${port}`);
});
