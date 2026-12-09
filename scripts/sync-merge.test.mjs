// Run: node --test scripts/sync-merge.test.mjs   (Node 22.18+ runs the .ts import directly)
import test from "node:test";
import assert from "node:assert/strict";
import { mergeUpdate, mayDelete, pickFields, sameValue } from "../lib/sync-merge.ts";

const T0 = "2026-12-09T10:00:00Z";
const T1 = "2026-12-09T11:00:00Z";

test("server not newer than base: every field applies", () => {
  const r = mergeUpdate({ server: { updated_at: T0, title: "a", notes: "n" }, fields: { title: "b", notes: "m" }, baseFields: { title: "a", notes: "n" }, baseUpdatedAt: T0 });
  assert.deepEqual(r, { apply: { title: "b", notes: "m" }, dropped: [] });
});

test("server changed the same field: server wins, other field applies", () => {
  const r = mergeUpdate({
    server: { updated_at: T1, title: "server title", notes: "n" },
    fields: { title: "phone title", notes: "phone notes" },
    baseFields: { title: "a", notes: "n" },
    baseUpdatedAt: T0,
  });
  assert.deepEqual(r.apply, { notes: "phone notes" });
  assert.deepEqual(r.dropped, ["title"]);
});

test("server newer but changed a different field: phone change applies", () => {
  const r = mergeUpdate({ server: { updated_at: T1, title: "a", priority: "high" }, fields: { title: "b" }, baseFields: { title: "a" }, baseUpdatedAt: T0 });
  assert.deepEqual(r, { apply: { title: "b" }, dropped: [] });
});

test("server already holds the phone value: nothing to write, nothing dropped", () => {
  const r = mergeUpdate({ server: { updated_at: T1, status: "done" }, fields: { status: "done" }, baseFields: { status: "todo" }, baseUpdatedAt: T0 });
  assert.deepEqual(r, { apply: {}, dropped: [] });
});

test("server newer and no base for the field: server wins", () => {
  const r = mergeUpdate({ server: { updated_at: T1, title: "s" }, fields: { title: "p" }, baseUpdatedAt: T0 });
  assert.deepEqual(r.dropped, ["title"]);
});

test("array and time values compare by content", () => {
  assert.ok(sameValue(["a", "b"], ["a", "b"]));
  assert.ok(!sameValue(["a"], ["b"]));
  assert.ok(sameValue("09:30:00", "09:30"));
  assert.ok(sameValue(3, "3"));
  assert.ok(sameValue(null, undefined));
});

test("delete: phone delete wins only when the server row is unchanged since base", () => {
  assert.equal(mayDelete({ updated_at: T0 }, T0), true);
  assert.equal(mayDelete({ updated_at: T1 }, T0), false); // server edited it: the edit wins, row comes back
});

test("pickFields drops unknown columns", () => {
  assert.deepEqual(pickFields("tasks", { title: "x", id: "evil", updated_at: "x" }), { title: "x" });
  assert.deepEqual(pickFields("tasks", null), {});
});
