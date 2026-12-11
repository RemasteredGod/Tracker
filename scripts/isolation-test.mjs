// End-to-end tenant isolation test: owner + 4 customers (2 paid, 1 unpaid, 1 canceled), each with
// secret markers, checked across every page, export, MCP tools and server actions.
// Needs: npm run mock-db, then the dev server on :3123 against it:
//   SUPABASE_URL=http://127.0.0.1:54330 SUPABASE_SERVICE_ROLE_KEY=test APP_URL=http://localhost:3123 npx next dev -p 3123
// Run: npm run test:isolation   (on a fresh mock: it seeds its own data)

import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const PROJ = process.cwd();
const require = createRequire(PROJ + "/package.json");
const { SignJWT } = require("jose");
const BASE = "http://localhost:3123", MOCK = "http://127.0.0.1:54330";
const env = Object.fromEntries(readFileSync(PROJ + "/.env.local", "utf8").split(/\r?\n/).map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^["'](.*)["']$/, "$1")]));
const secret = new TextEncoder().encode(env.SESSION_SECRET);
let pass = 0, fail = 0;
const ok = (cond, label, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}${cond ? "" : "  " + extra}`); };

for (let i = 0; i < 120; i++) { try { const r = await fetch(BASE + "/signin"); if (r.ok) break; } catch {} await new Promise((r) => setTimeout(r, 2000)); }

const OWNER = "00000000-0000-4000-8000-000000000001";
const U = { A: randomUUID(), B: randomUUID(), C: randomUUID(), D: randomUUID() };
const today = new Date().toISOString().slice(0, 10);
const post = (t, rows) => fetch(`${MOCK}/rest/v1/${t}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(rows) }).then((r) => { if (!r.ok) throw new Error(t + " " + r.status); });
await post("accounts", [
  { id: OWNER, email: "owner@yearlong.invalid", password_hash: "!", is_owner: true },
  { id: U.A, email: "alpha@example.com", name: "Alpha Person", password_hash: "x", timezone: "America/New_York" },
  { id: U.B, email: "bravo@example.com", name: "Bravo", password_hash: "x" },
  { id: U.C, email: "charlie@example.com", password_hash: "x" },
  { id: U.D, email: "delta@example.com", password_hash: "x" },
]);
await post("registrations", [
  { subscription_id: "sub_A", account_id: U.A, status: "active", first_paid_at: new Date().toISOString() },
  { subscription_id: "sub_B", account_id: U.B, status: "past_due", first_paid_at: new Date().toISOString() },
  { subscription_id: "sub_D", account_id: U.D, status: "canceled", first_paid_at: new Date().toISOString() },
]);
const ids = {};
for (const [who, uid] of [["OWNER", OWNER], ["ALPHA", U.A], ["BRAVO", U.B], ["CHARLIE", U.C], ["DELTA", U.D]]) {
  ids[who] = { task: randomUUID(), goal: randomUUID(), habit: randomUUID() };
  await post("goals", [{ id: ids[who].goal, user_id: uid, title: `${who}SECRETGOAL`, category: "personal", type: "milestone", timeframe: "yearly", status: "active", created_at: new Date().toISOString(), updated_at: new Date().toISOString() }]);
  await post("tasks", [{ id: ids[who].task, user_id: uid, title: `${who}SECRETTASK`, due_date: today, goal_id: ids[who].goal }]);
  await post("habits", [{ id: ids[who].habit, user_id: uid, name: `${who}SECRETHABIT`, archived: false, sort_order: 0, created_at: new Date().toISOString() }]);
  await post("journal_entries", [{ user_id: uid, date: today, went_well: `${who}SECRETJOURNAL` }]);
  await post("agent_activity", [{ user_id: uid, client_name: "Claude", tool: "add_task", summary: `${who}SECRETACTIVITY` }]);
}
const MARKERS = ["OWNER", "ALPHA", "BRAVO", "CHARLIE", "DELTA"];

// cookies
const ownerCookie = execFileSync("node", ["scripts/dev-session-cookie.mjs"], { cwd: PROJ, encoding: "utf8" }).trim().split(/\s+/).find((s) => s.includes("tracker_session=")) ?? "";
const acct = async (id) => "yl_account=" + (await new SignJWT({ sv: 0 }).setProtectedHeader({ alg: "HS256" }).setSubject(id).setAudience("yearlong-account").setIssuedAt().setExpirationTime("1h").sign(secret));
const C = { OWNER: ownerCookie.replace(/;.*$/, ""), ALPHA: await acct(U.A), BRAVO: await acct(U.B), CHARLIE: await acct(U.C), DELTA: await acct(U.D) };
ok(C.OWNER.startsWith("tracker_session="), "owner cookie minted", C.OWNER.slice(0, 40));
const get = (path, cookie) => fetch(BASE + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });

// 1. pages: each paid user sees only their own markers
const PAGES = ["/", "/tasks", "/tasks?view=today", "/goals", "/tracker", "/growth", "/calendar", "/settings", `/goals/${"GOALID"}`];
for (const who of ["OWNER", "ALPHA", "BRAVO"]) {
  for (const raw of PAGES) {
    const path = raw.replace("GOALID", ids[who].goal);
    const r = await get(path, C[who]);
    const html = await r.text();
    const leaked = MARKERS.filter((m) => m !== who && html.includes(`${m}SECRET`));
    ok(r.status === 200 && leaked.length === 0, `${who} ${path}: 200, no one else's data`, `status ${r.status} leaked ${leaked}`);
  }
  const t = await (await get("/tasks", C[who])).text();
  ok(t.includes(`${who}SECRETTASK`), `${who} sees own task on /tasks`);
  const g = await (await get("/goals", C[who])).text();
  ok(g.includes(`${who}SECRETGOAL`), `${who} sees own goal on /goals`);
  const s = await (await get("/settings", C[who])).text();
  ok(s.includes(`${who}SECRETACTIVITY`), `${who} sees own AI activity in settings`);
}
// another user's goal page by id
for (const [who, other] of [["ALPHA", "BRAVO"], ["BRAVO", "OWNER"], ["OWNER", "ALPHA"]]) {
  const r = await get(`/goals/${ids[other].goal}`, C[who]);
  const html = await r.text();
  ok(!html.includes(`${other}SECRET`), `${who} opening ${other}'s goal URL gets nothing of it`, `status ${r.status}`);
}
// timezone: Alpha's settings show New York
ok((await (await get("/settings", C.ALPHA)).text()).includes("America/New_York"), "ALPHA's own timezone is used");

// 2. gate
const loc = (r) => r.headers.get("location") ?? "";
let r = await get("/tasks", C.CHARLIE); ok(r.status >= 300 && r.status < 400 || (await r.text()).includes("NEXT_REDIRECT"), "unpaid CHARLIE is redirected away from /tasks", `${r.status} ${loc(r)}`);
r = await get("/tasks", C.DELTA); const dhtml = await r.text(); ok(!dhtml.includes("DELTASECRET"), "canceled DELTA can't see the app", `${r.status} ${loc(r)}`);
r = await get("/tasks"); ok(r.status === 307 && loc(r).includes("/signin"), "signed-out visitor goes to /signin", `${r.status} ${loc(r)}`);
r = await get("/api/export?format=json", C.CHARLIE); ok(r.status === 401, "unpaid export is refused", r.status);
r = await get("/tasks", "yl_account=forged.token.value"); ok(r.status === 307, "forged customer cookie bounced by proxy", r.status);
r = await get("/tasks", C.ALPHA.replace("yl_account=", "tracker_session=")); ok(r.status === 307, "customer token used as owner cookie is refused", r.status);

// 3. export
for (const who of ["ALPHA", "BRAVO", "OWNER"]) {
  const body = await (await get("/api/export?format=json", C[who])).text();
  const leaked = MARKERS.filter((m) => m !== who && body.includes(`${m}SECRET`));
  ok(body.includes(`${who}SECRETTASK`) && leaked.length === 0, `${who} export has own data only`, `leaked ${leaked}`);
  const csv = await (await get("/api/export?format=csv&table=tasks", C[who])).text();
  ok(!MARKERS.some((m) => m !== who && csv.includes(`${m}SECRET`)), `${who} CSV export has own data only`);
}

// 4. concurrency: 40 interleaved requests from two users at once
const results = await Promise.all(Array.from({ length: 40 }, (_, i) => { const who = i % 2 ? "ALPHA" : "BRAVO"; return get("/tasks", C[who]).then((x) => x.text()).then((h) => ({ who, h })); }));
ok(results.every(({ who, h }) => h.includes(`${who}SECRETTASK`) && !MARKERS.some((m) => m !== who && h.includes(`${m}SECRET`))), "40 concurrent requests from ALPHA and BRAVO never mix");

// 5. MCP: tokens per account
const sha = (s) => createHash("sha256").update(s).digest("hex");
await post("oauth_clients", [{ id: "https://claude.ai/oauth/mcp-client", name: "Claude", redirect_uris: ["https://claude.ai/cb"], kind: "cimd", approved_at: new Date().toISOString() }]);
const tok = {};
for (const [who, uid] of [["ALPHA", U.A], ["BRAVO", U.B], ["DELTA", U.D]]) {
  tok[who] = "trk_at_" + randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  await post("oauth_grants", [{ user_id: uid, client_id: "https://claude.ai/oauth/mcp-client" }]);
  await post("oauth_tokens", [{ token_hash: sha(tok[who]), client_id: "https://claude.ai/oauth/mcp-client", user_id: uid, kind: "access", expires_at: new Date(Date.now() + 3600e3).toISOString() }]);
}
let rpc = 0;
const mcp = async (token, name, args) => {
  const res = await fetch(BASE + "/api/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name, arguments: args } }) });
  const txt = await res.text(); let body = {}; try { body = JSON.parse(txt); } catch {}
  return { status: res.status, text: JSON.stringify(body.result ?? body.error ?? txt), isError: !!body.result?.isError };
};
let m = await mcp(tok.ALPHA, "list_tasks", {});
ok(m.text.includes("ALPHASECRETTASK") && !MARKERS.some((x) => x !== "ALPHA" && m.text.includes(`${x}SECRET`)), "MCP list_tasks as ALPHA: own tasks only", m.text.slice(0, 200));
m = await mcp(tok.BRAVO, "get_day_overview", {});
ok(m.text.includes("BRAVOSECRET") && !MARKERS.some((x) => x !== "BRAVO" && m.text.includes(`${x}SECRET`)), "MCP get_day_overview as BRAVO: own day only", m.text.slice(0, 200));
m = await mcp(tok.ALPHA, "update_task", { id: ids.BRAVO.task, title: "HACKED" });
m = await mcp(tok.ALPHA, "delete_task", { id: ids.BRAVO.task });
m = await mcp(tok.ALPHA, "complete_task", { id: ids.OWNER.task });
let dump = await (await fetch(MOCK + "/__dump")).json();
const task = (id) => dump.tasks.find((t) => t.id === id);
ok(task(ids.BRAVO.task)?.title === "BRAVOSECRETTASK", "MCP: ALPHA can't rename or delete BRAVO's task by id");
ok(task(ids.OWNER.task)?.status !== "done", "MCP: ALPHA can't complete the owner's task by id");
m = await mcp(tok.ALPHA, "add_task", { title: "ALPHA-NEW-VIA-AI" });
dump = await (await fetch(MOCK + "/__dump")).json();
ok(dump.tasks.find((t) => t.title === "ALPHA-NEW-VIA-AI")?.user_id === U.A, "MCP add_task lands in ALPHA's account");
m = await mcp(tok.BRAVO, "list_tasks", {});
ok(!m.text.includes("ALPHA-NEW-VIA-AI"), "BRAVO doesn't see ALPHA's new task");
m = await mcp(tok.BRAVO, "save_journal", { went_well: "BRAVO-JOURNAL-2" });
dump = await (await fetch(MOCK + "/__dump")).json();
const jA = dump.journal_entries.find((j) => j.user_id === U.A && j.date === today);
ok(jA?.went_well === "ALPHASECRETJOURNAL", "BRAVO saving today's journal leaves ALPHA's same-day entry alone", JSON.stringify(jA));
m = await mcp(tok.DELTA, "list_tasks", {});
ok(m.status === 401, "MCP refuses a canceled account's token", m.status);
// disconnect: ALPHA's grant removed -> ALPHA's token dies, BRAVO's survives
await fetch(`${MOCK}/rest/v1/oauth_grants?user_id=eq.${U.A}`, { method: "DELETE" });
ok((await mcp(tok.ALPHA, "list_tasks", {})).status === 401, "after ALPHA disconnects Claude, ALPHA's token stops working");
ok((await mcp(tok.BRAVO, "list_tasks", {})).status === 200, "BRAVO's Claude connection keeps working");

// 6. server actions: ALPHA calling task actions on other people's ids
const manifestPath = [PROJ + "/.next/dev/server/server-reference-manifest.json", PROJ + "/.next/server/server-reference-manifest.json"].find(existsSync);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const actionId = (name) => Object.entries(manifest.node).find(([, v]) => v.exportedName === name && JSON.stringify(v).includes("task-actions"))?.[0];
const act = async (cookie, name, args) => {
  const id = actionId(name);
  if (!id) return { status: 0, text: "no action id for " + name };
  const res = await fetch(BASE + "/tasks", { method: "POST", headers: { cookie, "next-action": id, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component" }, body: JSON.stringify(args), redirect: "manual" });
  return { status: res.status, text: await res.text() };
};
let a = await act(C.ALPHA, "updateTask", [ids.BRAVO.task, { title: "HACKED-BY-ACTION" }]);
a = await act(C.ALPHA, "deleteTask", [ids.OWNER.task]);
const dl = await act(C.ALPHA, "deleteTask", [ids.ALPHA.task]);
dump = await (await fetch(MOCK + "/__dump")).json();
ok(dl.status === 200 && !dump.tasks.find((t) => t.id === ids.ALPHA.task), "server action: ALPHA can delete own task", `${dl.status} ${dl.text.slice(0, 120)}`);
ok(task(ids.BRAVO.task)?.title === "BRAVOSECRETTASK" && dump.tasks.find((t) => t.id === ids.BRAVO.task), "server action: ALPHA can't change BRAVO's task");
ok(!!dump.tasks.find((t) => t.id === ids.OWNER.task), "server action: ALPHA can't delete the owner's task");
// restore (undo) can't overwrite someone else's row
a = await act(C.ALPHA, "restoreTasks", [[{ ...task(ids.BRAVO.task), title: "STOLEN", user_id: U.A }]]);
dump = await (await fetch(MOCK + "/__dump")).json();
ok(dump.tasks.find((t) => t.id === ids.BRAVO.task)?.user_id === U.B && dump.tasks.find((t) => t.id === ids.BRAVO.task)?.title === "BRAVOSECRETTASK", "undo-restore with BRAVO's task id doesn't take it over", `${a.status}`);
a = await act(C.CHARLIE, "createTask", [{ title: "CHARLIE-UNPAID-WRITE" }]);
dump = await (await fetch(MOCK + "/__dump")).json();
ok(!dump.tasks.find((t) => t.title === "CHARLIE-UNPAID-WRITE"), "unpaid CHARLIE can't write through a server action");
a = await act(C.ALPHA, "createTask", [{ title: "ALPHA-ACTION-TASK" }]);
dump = await (await fetch(MOCK + "/__dump")).json();
ok(dump.tasks.find((t) => t.title === "ALPHA-ACTION-TASK")?.user_id === U.A, "server action createTask lands in ALPHA's account", a.text.slice(0, 150));

// 7. the public day page shows the owner's day to everyone, never the visitor's own
const pub = await (await get("/today", C.ALPHA)).text();
ok(!pub.includes("ALPHASECRET"), "public /today as ALPHA doesn't show ALPHA's data");

// 8. new pages
let h = await (await get("/plan")).text();
ok(h.includes("Your plan for 2027") && !h.includes("Your plan</h2>"), "/plan is public and shows no personal band to visitors");
h = await (await get("/plan", C.ALPHA)).text();
ok(h.includes("Your plan</h2>") && h.includes("Open Yearlong") && h.includes("Manage billing"), "/plan shows ALPHA their own plan with Open and Manage billing");
h = await (await get("/plan", C.CHARLIE)).text();
ok(h.includes("not registered yet") && !h.includes("Open Yearlong"), "/plan tells unpaid CHARLIE to finish registering");
h = await (await get("/pricing")).text();
ok(!h.includes("Billed once") && h.includes("USD a year") && !h.includes("Android app that works offline"), "/pricing says yearly and lists only live features");
h = await (await get("/account", C.ALPHA)).text();
ok(h.includes("Open Yearlong") && h.includes("Manage billing"), "/account offers ALPHA Open Yearlong and Manage billing");
h = await (await get("/account", C.DELTA)).text();
ok(!h.includes("Open Yearlong"), "/account offers canceled DELTA no Open button");
r = await get("/signin", C.ALPHA); ok(r.status === 307 && loc(r) === "/", "paid ALPHA on /signin goes straight into the app", r.status + " " + loc(r));
r = await get("/signin?next=/goals", C.ALPHA); ok(loc(r) === "/goals", "sign-in honors a same-site next", loc(r));
r = await get("/signin?next=//evil.example", C.ALPHA); ok(loc(r) === "/", "sign-in ignores an off-site next", loc(r));
r = await get("/signin", C.CHARLIE); ok(loc(r) === "/account", "unpaid CHARLIE on /signin goes to /account", loc(r));
h = await (await get("/terms")).text();
ok(!h.includes("does not renew by itself") && h.includes("renews automatically"), "terms describe the yearly renewal");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
