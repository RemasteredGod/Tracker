// Fails when code reads or writes a user's table through the unscoped client.
//
// Tracker data must go through udb() / ownerDb() / scopedDb() (lib/tenant.ts),
// which pin every query to one account. The raw service-role client db() may
// touch those tables only in the places listed below, each reviewed by hand.
// Run: npm run check:tenancy
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const OWNED = ["goals", "goal_milestones", "goal_updates", "tasks", "habits", "habit_logs", "metrics", "metric_logs",
  "journal_entries", "weekly_reviews", "push_subscriptions", "bookings", "agent_activity", "sync_ops", "sync_tombstones"];

// file -> tables it may touch with db(), and why
const ALLOWED = {
  "lib/tenant.ts": OWNED,                                   // builds the scoped client itself
  "app/api/cron/reminders/route.ts": ["push_subscriptions"], // lists which accounts have devices, then runs as each
  "app/push-actions.ts": ["push_subscriptions"],            // hands a browser's push endpoint over to whoever signed in on it
  "lib/oauth.ts": ["agent_activity"],                       // housekeeping: drops every account's activity older than 90 days
};

const root = process.cwd();
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
})(join(root, "app"));
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
})(join(root, "lib"));

const problems = [];
for (const file of files) {
  const rel = relative(root, file).replace(/\\/g, "/");
  const src = readFileSync(file, "utf8");
  // db().from("x") directly, or a client held in a variable: const sb = db(); sb.from("x")
  const holders = [...src.matchAll(/const (\w+) = db\(\);/g)].map((m) => m[1]);
  const patterns = [/(?<![\w.])db\(\)\s*\.from\(\s*["'`](\w+)["'`]/g, ...holders.map((h) => new RegExp(`(?<![\\w.])${h}\\.from\\(\\s*["'\`](\\w+)["'\`]`, "g"))];
  for (const re of patterns) {
    for (const m of src.matchAll(re)) {
      const table = m[1];
      if (!OWNED.includes(table)) continue;
      if ((ALLOWED[rel] ?? []).includes(table)) continue;
      const line = src.slice(0, m.index).split("\n").length;
      problems.push(`${rel}:${line}  db() on "${table}": use udb(), ownerDb() or scopedDb(userId)`);
    }
  }
  // A dynamic table name through the raw client can't be checked.
  for (const m of rel === "lib/tenant.ts" ? [] : src.matchAll(/(?<![\w.])db\(\)\s*\.from\(\s*(?!["'`])/g)) {
    const line = src.slice(0, m.index).split("\n").length;
    problems.push(`${rel}:${line}  db().from(<variable>): name the table, or use udb()`);
  }
}

// Every server action in the app's action files must resolve its user and pin it with enterAs():
// a server action doesn't share React's per-request cache, so without it udb() has no user.
// Public by design: the customer account flows (signup, signin…), the owner login and the
// visitor booking form, which run before there is a user or as the owner explicitly.
const PUBLIC_ACTION_FILES = new Set(["app/account/actions.ts", "app/login/actions.ts", "app/today/book-actions.ts"]);
const PUBLIC_ACTIONS = new Set(["logout"]);
for (const file of files) {
  const rel = relative(root, file).replace(/\\/g, "/");
  const src = readFileSync(file, "utf8");
  if (!/^["']use server["']/.test(src.trimStart()) || PUBLIC_ACTION_FILES.has(rel)) continue;
  for (const m of src.matchAll(/export async function (\w+)\(/g)) {
    if (PUBLIC_ACTIONS.has(m[1])) continue;
    const body = src.slice(m.index, src.indexOf("\n}", m.index));
    if (!body.includes("enterAs(")) {
      const line = src.slice(0, m.index).split("\n").length;
      problems.push(`${rel}:${line}  server action ${m[1]} never calls enterAs(await requireSession())`);
    }
  }
}

if (problems.length) {
  console.error(`Tenancy check failed (${problems.length}):\n  ` + problems.join("\n  "));
  process.exit(1);
}
console.log(`Tenancy check passed: ${files.length} files, no unscoped access to user tables.`);
