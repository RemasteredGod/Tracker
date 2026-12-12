// Run: node --test scripts/calendar-connect.test.mjs   (Node 22.18+ runs the .ts imports directly)
import test from "node:test";
import assert from "node:assert/strict";
import { checkIcsUrl, isPrivateIp } from "../lib/ics-url.ts";
import { expandIcs, parseIcs } from "../lib/ics-expand.ts";
import { decryptSecret, encryptSecret } from "../lib/calendar-crypto.ts";

test("accepts https and webcal links, reads webcal as https", () => {
  const a = checkIcsUrl("https://calendar.example.com/feed.ics?token=abc");
  assert.ok(a.ok);
  const b = checkIcsUrl("  webcal://p01-caldav.icloud.com/published/2/abc  ");
  assert.ok(b.ok);
  assert.equal(b.url.protocol, "https:");
});

test("rejects other schemes, credentials, odd ports and junk", () => {
  for (const bad of ["", "http://example.com/a.ics", "ftp://example.com/a.ics", "file:///etc/passwd", "javascript:alert(1)",
    "https://user:pw@example.com/a.ics", "https://example.com:8080/a.ics", "not a url", "https://" + "a".repeat(3000) + ".com"]) {
    assert.equal(checkIcsUrl(bad).ok, false, bad);
  }
});

test("blocks private, loopback, link-local and metadata addresses", () => {
  for (const bad of [
    "https://localhost/a.ics", "https://foo.localhost/a.ics", "https://127.0.0.1/a.ics", "https://127.1/a.ics",
    "https://2130706433/a.ics", "https://0x7f.0.0.1/a.ics", "https://10.0.0.5/a.ics", "https://172.16.0.1/a.ics",
    "https://192.168.1.1/a.ics", "https://169.254.169.254/latest/meta-data", "https://100.64.0.1/a.ics", "https://0.0.0.0/a.ics",
    "https://[::1]/a.ics", "https://[::ffff:127.0.0.1]/a.ics", "https://[::ffff:7f00:1]/a.ics", "https://[fe80::1]/a.ics",
    "https://[fd00::1]/a.ics", "https://intranet/a.ics", "https://printer.local/a.ics", "https://db.internal/a.ics",
  ]) {
    assert.equal(checkIcsUrl(bad).ok, false, bad);
  }
  assert.equal(checkIcsUrl("https://8.8.8.8/a.ics").ok, true);
  assert.equal(isPrivateIp("93.184.216.34"), false);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
  assert.equal(isPrivateIp("not-an-ip"), true);
});

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//test//EN
BEGIN:VEVENT
UID:one@test
DTSTART:20261214T090000Z
DTEND:20261214T100000Z
SUMMARY:Standup
LOCATION:Room 1
END:VEVENT
BEGIN:VEVENT
UID:weekly@test
DTSTART:20261207T120000Z
DTEND:20261207T130000Z
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Weekly
END:VEVENT
BEGIN:VEVENT
UID:weekly@test
RECURRENCE-ID:20261214T120000Z
DTSTART:20261214T150000Z
DTEND:20261214T160000Z
SUMMARY:Weekly (moved)
END:VEVENT
BEGIN:VEVENT
UID:allday@test
DTSTART;VALUE=DATE:20261215
DTEND;VALUE=DATE:20261217
SUMMARY:Offsite
END:VEVENT
BEGIN:VEVENT
UID:gone@test
DTSTART:20261214T090000Z
DTEND:20261214T100000Z
STATUS:CANCELLED
SUMMARY:Cancelled
END:VEVENT
END:VCALENDAR`;

test("parses single, recurring, edited and all-day events; drops cancelled", () => {
  const events = expandIcs(parseIcs(ICS), "2026-12-14", "2026-12-21", "UTC");
  const titles = events.map((e) => `${e.startISO} ${e.title}`);
  assert.deepEqual(titles, [
    "2026-12-14 Standup",
    "2026-12-14 Weekly (moved)",
    "2026-12-15 Offsite",
    "2026-12-21 Weekly",
  ]);
  const off = events.find((e) => e.title === "Offsite");
  assert.equal(off.allDay, true);
  assert.equal(off.endISO, "2026-12-16");
  assert.equal(events[0].startMin, 540);
  assert.equal(events[0].location, "Room 1");
});

test("shows events in the viewer's time zone", () => {
  const [e] = expandIcs(parseIcs(ICS), "2026-12-14", "2026-12-14", "Asia/Kolkata");
  assert.equal(e.startMin, 14 * 60 + 30);
});

test("garbage is an error, not a hang", () => {
  assert.throws(() => parseIcs("<html>nope</html>"));
});

test("secrets round-trip, and fail for another owner, a changed value or a changed key", () => {
  process.env.CALENDAR_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
  const enc = encryptSecret("refresh-token-123", "user-a");
  assert.ok(!enc.includes("refresh-token"));
  assert.equal(decryptSecret(enc, "user-a"), "refresh-token-123");
  assert.throws(() => decryptSecret(enc, "user-b"));
  const parts = enc.split(".");
  parts[3] = Buffer.from("tampered").toString("base64url");
  assert.throws(() => decryptSecret(parts.join("."), "user-a"));
  process.env.CALENDAR_TOKEN_KEY = Buffer.alloc(32, 9).toString("hex");
  assert.throws(() => decryptSecret(enc, "user-a"));
});
