# F-001: public page

| | |
|---|---|
| **Status** | Merged |
| **Feature ID** | `F-001` |
| **Branch** | `feature/F-001-public-page` |
| **Base** | `main` at [`252cc06b0e`](https://github.com/RemasteredGod/Tracker/commit/252cc06b0ec53e1050eae403b3fbca03b996274d) |
| **Merge commit** | [`b8cf0dce8c`](https://github.com/RemasteredGod/Tracker/commit/b8cf0dce8c064a2f0feb7d0915b37a200c250b6c) |
| **Tag** | `feature-F-001` |
| **Requested** | 2026-12-06T05:55:34.517Z |
| **Approved** | 2026-12-06T05:58:34.825Z by user |
| **Merged** | 2026-12-06T06:39:58.467Z |
| **bb thread** | `thr_ej39m7gn3r` |

## Request

the public page should show daily calender along with book a slot, it should have ip trackking and capcha verfication so that no  one misutilises it and it should be the landing page, it should show my calender with all the tasks for the day

## What changed

#### F-001 public page: day calendar and book a slot

##### What changed
- **Landing page** (`/` when signed out, `/today`, `/public`) is now a public **day calendar**:
  - an hour-by-hour timeline of your tasks (including upcoming repeats of recurring tasks);
  - done/pending stats and the task list;
  - a day strip covering today plus the next 13 days (`?date=YYYY-MM-DD`; `proxy.ts` now keeps the query when it rewrites `/`).
  - Google Calendar events show only as **Busy**, without titles. Bookings show as **Booked**.
- **Book a slot:** visitors pick a free 30-minute slot inside `BOOKING_HOURS` (default `10-18`, app timezone, `off` to disable), then enter a name, an email and an optional note. A slot is offered only if it starts at least 1 hour ahead and doesn't overlap a timed task, a timed Google event or another booking. All-day events don't block. The server re-checks the slot before saving it. You get a push notification for each booking.
- **Captcha:**
  - Cloudflare Turnstile when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set. The CSP then opens only `https://challenges.cloudflare.com`.
  - Otherwise a built-in arithmetic captcha: HMAC-signed, expires after 10 minutes, with a honeypot field and a 3-second minimum fill time.
  - Each solve can be used for one booking only.
- **IP tracking and limits:**
  - Each booking stores the IP, a salted IP hash and the user agent.
  - Each IP can make 2 bookings per 24 h and hold 1 upcoming booking. There are 20 bookings per 24 h in total.
  - 10 failed captchas lock that IP out of booking for 1 hour.
  - A unique index on (date, start) stops double-booking races.
- **Owner side:** `/calendar` shows bookings in yellow, plus an **Upcoming bookings** list with name, email, note, IP and a **Cancel** button.

##### Files
- New: `lib/booking.ts`, `app/today/book-actions.ts` (public server action), `app/today/booking-form.tsx`, `app/booking-actions.ts` (owner cancel)
- Changed: `app/today/page.tsx`, `lib/public-today.ts`, `app/(app)/calendar/page.tsx`, `proxy.ts`, `next.config.ts`
- Docs and config: `supabase/schema.sql` (new `bookings` table), `.env.example`, `README.md`, `SECURITY.md`, `FEATURES.md`

##### How to use
1. Run the new `bookings` section of `supabase/schema.sql` in the Supabase SQL editor. Until you do, the page says "Booking isn't available right now".
2. Optional: set `BOOKING_HOURS`.
3. Recommended: create a free Cloudflare Turnstile widget and set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel, then **redeploy**, because the CSP is built at build time.
4. Signed-out visitors to `/` see the calendar and can book. You see and cancel bookings on **Calendar**.

##### Testing
- `bb feature test`: typecheck and build passed.
- Manual end-to-end check against a mock Supabase REST server in headless Chrome:
  - the page renders the timeline, tasks and 22 free slots;
  - a wrong captcha is rejected, gives a fresh challenge, keeps the typed fields and records 1 failure against the IP hash;
  - a correct answer books the slot (stored with IP, user agent and captcha ref);
  - after a reload the slot shows as "Booked" and leaves the list;
  - a second booking from the same IP is refused ("You already have an upcoming booking").
  - This check found and fixed a bug where a failed attempt silently lost the chosen slot.
- Not exercised: Turnstile against Cloudflare (needs real keys) and push delivery.

##### Rollback
Revert the merge commit. The `bookings` table is additive; drop it with `drop table bookings;` if you want it gone.

## Conflict and duplicate check

**Verdict:** overlap

#### F-001 public page — conflict / duplicate check

##### What I checked
- Routing and auth gate: `proxy.ts`, `app/today/page.tsx`, `app/public/page.tsx`, `app/login/*`
- Public data loader: `lib/public-today.ts`
- Owner calendar: `app/(app)/calendar/page.tsx`, `calendar-add.tsx`, `lib/calendar.ts` (Google iCal), `lib/recurrence.ts`
- Abuse protection: `lib/throttle.ts` (login brute-force, hashed-IP keys), `SECURITY.md`, CSP in `next.config.ts`
- Schema: `supabase/schema.sql`; docs: `README.md`, `FEATURES.md`, `docs/` (no `docs/features/` yet)
- Grep for captcha / turnstile / recaptcha / booking: nothing exists.
- In-flight features: none.

##### Findings
1. **Landing page already exists (overlap).** Commit 252cc06 added a public read-only page: `proxy.ts` rewrites signed-out `/` to `/today`; `/public` re-exports it. It shows today's top-level tasks (title, time, priority, done) and counts, via `lib/public-today.ts`. "It should be the landing page" and "show all the tasks for the day" are therefore already partly done — this feature should **extend** that page, not add a new route.
2. **Daily calendar view exists only for the signed-in owner** (`app/(app)/calendar/page.tsx`: TimeGrid/day view, tasks + recurring "ghost" repeats + Google events). Nothing public. The public day timeline should reuse the same data sources (tasks, `occurrencesBetween`, `getCalendarEvents`, `eventOnDay`).
3. **Booking: nothing exists.** "slot" hits are only the owner's add-task-at-time UI. No bookings table.
4. **Captcha: nothing exists.** CSP is locked to `'self'` (script/frame/connect), so a third-party captcha (e.g. Cloudflare Turnstile) requires CSP additions — a deliberate change to the security posture documented in `SECURITY.md` §3.
5. **IP tracking:** `lib/throttle.ts` already reads the client IP from `x-forwarded-for` and hashes it with `SESSION_SECRET` for login throttling. Booking rate-limits can reuse that approach.
6. **Privacy constraint:** `lib/public-today.ts` deliberately exposes only task title/time/priority/done; Google event titles, notes etc. are never public. A public calendar must keep this (show events as "Busy").

##### Verdict: overlap
The landing page part exists and must be extended in place (same routes `/`, `/today`, `/public`; same loader). Booking, captcha and IP tracking are new. Nothing would break if the existing page keeps its routes and privacy rules; the CSP change for a captcha provider is the one thing to handle carefully.

## Design review

**Verdict:** approve

#### F-001 design review

##### Approach
Extend the existing public landing page (`/` for signed-out visitors, `/today`, `/public`) instead of adding a new route.

1. **Daily calendar.** The page becomes a day timeline (07:00–22:00, it grows to fit) for the selected day. Visitors can move through today and the next 13 days (`?date=`). It shows:
   - the owner's top-level tasks for that day, including future repeats of recurring tasks, with title, time and done state, as the page does today;
   - Google Calendar events as anonymous **"Busy"** blocks, with no title or location;
   - booked slots as "Booked".
   The done/pending stats stay at the top.
2. **Book a slot.** There are 30-minute slots inside booking hours (`BOOKING_HOURS`, default `10-18`, app timezone). A slot is free when it is in the future (at least 1 hour ahead), doesn't overlap a timed task (counted as 30 min), a Google event (all-day events are ignored as "busy" unless transparent… simplified: all-day events don't block) or an existing booking. The visitor picks a slot, enters a name, an email and an optional note, solves the captcha and submits. A server action re-checks everything and inserts into the new `bookings` table. The owner gets a push notification (if push is set up).
3. **Captcha.** If `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY` are set, the page uses Cloudflare Turnstile, verified server-side with the visitor's IP, and the CSP opens only `https://challenges.cloudflare.com` for script/frame/connect. Without those keys there is a built-in fallback: a server-generated arithmetic challenge, HMAC-signed with `SESSION_SECRET`, that expires after 10 minutes and works only once (the token hash is stored with the booking). This keeps the default CSP fully `'self'`.
4. **IP tracking and abuse limits.** Each booking stores the client IP (`x-forwarded-for`, first hop) plus its salted hash and the user agent. Limits:
   - each IP hash can make at most 2 bookings in 24 h and hold at most 1 upcoming booking;
   - at most 20 bookings in 24 h across everyone;
   - failed captcha attempts are counted per IP in the existing `login_attempts` table (key `book:<hash>`); after 10 failures the IP is locked out for an hour.
   - A unique partial index on (date, start) for active bookings stops double-booking races.
5. **Owner side.** Bookings appear on `/calendar` as items (distinct colour) with name, email, note and IP. The owner can cancel a booking, which frees the slot.

##### Files
- add `lib/booking.ts`: slot computation, IP/rate limits, captcha (Turnstile and the built-in fallback)
- add `app/today/book-actions.ts`: public server action, with no session required and strict input validation
- add `app/today/booking-form.tsx`: client form (`useActionState`)
- change `lib/public-today.ts` to load the selected day: tasks, ghosts, busy blocks, bookings, free slots
- change `app/today/page.tsx` to the timeline UI with the slot picker
- change `app/(app)/calendar/page.tsx` to show bookings, and add a cancel action in `app/booking-actions.ts`
- change `next.config.ts` to add the conditional Turnstile CSP origins
- update `supabase/schema.sql`, `.env.example`, `README.md` and `SECURITY.md`

##### Schema
New table `bookings` (id, date, start_min, end_min, name, email, note, ip, ip_hash, user_agent, captcha_ref unique, status `booked|cancelled`, created_at). RLS on, no policies. Unique index on (date,start_min) where status='booked'. The change is additive; roll it back with `drop table bookings`.

##### Senior-review critique
- **Privacy:** Google event titles stay private ("Busy"). Task titles were already public by the owner's earlier choice, and the spec says "show my calendar with all the tasks". Future days now expose upcoming task titles too, which is a small widening. It is capped at 14 days.
- **Storing raw IPs** is what the user asked for ("ip tracking"). Only the owner sees them, and the table is service-role only. This is documented in SECURITY.md.
- **The public server action is a new unauthenticated write path.** Mitigations: captcha, per-IP and global caps, length limits (name ≤ 80, email ≤ 120 and validated, note ≤ 500), everything re-validated server-side, and the slot re-checked for freeness at insert time. A push failure never fails the booking.
- **The built-in captcha is weaker than Turnstile** against a determined bot. The IP and global caps bound the damage, and the docs recommend setting the Turnstile keys.
- **The bookings table has to be created** (schema.sql). If it's missing, the page still renders and the booking UI says booking is unavailable.
- **Out of scope:** email confirmations, and visitors rescheduling or cancelling.

##### Testing
`bb feature test` (typecheck and build). Manual: run `next dev`, load `/` signed out, check the timeline renders, the free slots and a booking. A booking needs a configured Supabase. If no DB is reachable, I'll check that the page degrades gracefully, and check the slot logic and captcha with a small script.

Verdict: approve. The defaults are chosen above (Busy events, 10–18 booking hours, 30-min slots, Turnstile optional with a built-in fallback). They are easy to change through env variables.

## Tests

Ran on `b8ed961584` (attempt 2): **passed**

| Command | Exit | Time |
|---|---|---|
| `npm run typecheck` | 0 | 1s |
| `npm run build` | 0 | 4s |

## Commits

- b8ed961 Booking form: keep the picked slot across failed attempts
- 6dcaf97 Public landing page: day calendar and book a slot with captcha and IP limits

## Files changed

```
M	.env.example
M	FEATURES.md
M	README.md
M	SECURITY.md
M	app/(app)/calendar/page.tsx
A	app/booking-actions.ts
A	app/today/book-actions.ts
A	app/today/booking-form.tsx
M	app/today/page.tsx
A	lib/booking.ts
M	lib/public-today.ts
M	next.config.ts
M	proxy.ts
M	supabase/schema.sql
```

## Rollback

Revert the merge (keeps history, safe on a shared branch):

```sh
git checkout main
git revert -m 1 b8cf0dce8c064a2f0feb7d0915b37a200c250b6c
git push origin main
```

Or run `bb feature rollback F-001`, which does the same and updates this doc.

The code before this feature is tagged `feature-F-001-base` (252cc06b0e).
