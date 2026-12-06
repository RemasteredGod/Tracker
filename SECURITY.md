# Security analysis

Reviewed on 5 Dec 2026, before launch. It covers the code in this repository, the Supabase schema and the deployment on Vercel.

## What we're protecting

This is a **single-user** app. One person logs in with an ID and password from env variables, and there are no other accounts. The data is personal but valuable: tasks, goals, habits, journal entries and weekly reflections.

| Asset | Where it lives | If leaked |
| --- | --- | --- |
| All tracker data | Supabase Postgres | Private life details exposed |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel env (server only) | Full read/write to the database |
| `APP_PASSWORD`, `SESSION_SECRET` | Vercel env | Anyone can log in or forge sessions |
| `GOOGLE_CALENDAR_ICS_URL` | Vercel env | Read access to your Google Calendar |
| `VAPID_PRIVATE_KEY`, `CRON_SECRET` | Vercel env | Send push to your devices, trigger reminder runs |
| Session cookie | Your browsers | Logged-in access until it expires |
| AI app access and refresh tokens | The AI app (Claude, ChatGPT…); only SHA-256 hashes in Supabase | Read and change tasks, habits, goals and journal until you press Disconnect |

**Attackers considered:**
- Anyone on the internet who finds the URL.
- A malicious website you visit while logged in (CSRF, clickjacking).
- Someone who briefly gets your unlocked device or a copy of the cookie.
- A compromised dependency.

## Architecture in one paragraph

The browser only ever talks to the Next.js app. Every page and server action checks a signed session cookie:
- `proxy.ts` checks it first.
- Every action and loader checks it again (`requireSession()`), as defence in depth.

A few routes carry their own credentials instead of the cookie, and `proxy.ts` lists them by exact path rather than by pattern:
- **`/api/mcp`**, the AI connector, takes an OAuth bearer token and **never reads the cookie**: a browser session alone can't drive the tools. This is the one route where data changes without the session cookie, so it gets its own section below.
- **`/api/oauth/token`, `/register`, `/revoke`** and the **`/.well-known/` discovery documents** are public by design (OAuth). `/api/oauth/decide`, the consent decision, checks the session cookie itself.
- **`/api/cron/*`** takes `CRON_SECRET`.
- The public landing page and booking (see below).

The server talks to Supabase with the service-role key. The key is never sent to the browser: `lib/supabase.ts` is `server-only`. Row Level Security is enabled on every table with **no policies**, so the public `anon` key can read nothing even if someone has it. Google Calendar is read server-side from the iCal URL. Push notifications are sent server-side with VAPID keys.

## Findings

Severity is for this app's single-user context.

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | Login brute force was only limited in the browser | **High** | Fixed |
| 2 | Session token contained an unsalted hash of ID + password | **Medium** | Fixed |
| 3 | No security headers (clickjacking, CSP, HSTS, sniffing) | **Medium** | Fixed |
| 4 | Login `next=` redirect checked with string rules | Low | Fixed |
| 5 | Task ID put into a PostgREST filter string without validation | Low | Fixed |
| 6 | "Undo delete" re-inserted whatever columns the browser sent | Low | Fixed |
| 7 | CSV export allowed spreadsheet formula injection | Low | Fixed |
| 8 | Notification click could open any URL in the payload | Low | Fixed |
| 9 | No warning for a short password | Info | Fixed (Settings warns) |

### 1. Login brute force (High, fixed)

**Before.** After a wrong password, the form showed a countdown that grew with each attempt. But the attempt counter lived in the *browser's* form state. A script calling the login endpoint directly simply sends "attempt 0" every time. The only server-side cost was an 800 ms delay, and parallel requests made even that irrelevant. Password strength was the only protection.

**Fix.** `lib/throttle.ts` stores failures in a Supabase table (`login_attempts`), so the limit holds across Vercel's many short-lived server instances.
- **Per IP** (hashed with `SESSION_SECRET`): 5 free attempts. Then the lock grows from 1 to 2, 4 and so on, up to 60 minutes.
- **Globally:** more than 100 failures in 15 minutes locks all logins for 15 minutes. This stops attacks spread across many IPs.
- **While locked, the password isn't even checked.** An attacker learns nothing, and the attempt isn't counted again.

**Verified.** After 5 scripted wrong attempts, page reloads didn't help. The correct password was then refused until the lock expired.

### 2. Password hash inside the session token (Medium, fixed)

**Before.** The session JWT carried a fingerprint so that changing the password logs out every device. The fingerprint was a plain SHA-256 of `ID + password`, truncated to 96 bits. JWT payloads are only base64, not encrypted. Anyone who obtained a token, for example from a synced browser profile or a backup, could crack the password offline at GPU speed.

**Fix.** The fingerprint is now an HMAC keyed with `SESSION_SECRET`. Without the server secret it reveals nothing. Side effect: every device is signed out once after deploying.

### 3. Security headers (Medium, fixed)

**Before.** No headers. Any website could put the app in an invisible frame and trick clicks: Delete, Move all to today, Log out. There was no Content-Security-Policy and no HSTS.

**Fix** (`next.config.ts`):
- **Clickjacking:** `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'`.
- **Content-Security-Policy** (production): everything from `'self'`, with no third-party script, style, font or connect origins. The browser never needs one, because Supabase, Google and push are all server-side.
- **Other headers:** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, a restrictive `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin` (except `/login` and `/oauth/*`, see the AI connectors section).
- **Caching:** `Cache-Control: no-store` on `/api/*` and `/.well-known/*`.

**Verified.** On a production build: every page and quick add worked with zero CSP violations, and the service worker registered.

### 4. Open redirect check (Low, fixed)

`/login?next=…` was checked with "starts with `/` but not `//`". Browsers strip tabs and newlines from URLs, so values like `/\t/evil.example` can turn into `//evil.example`. The value is now parsed with `new URL()` and accepted only if it stays on the same origin.

**Verified with:** `//evil`, `/\t/evil`, `/\evil`, `https://evil` and `/%5C%5Cevil`. All stayed on the app.

### 5. Filter string injection (Low, fixed)

`deleteTask` built `.or("id.eq.<id>,parent_id.eq.<id>")` from the ID the browser sent. A crafted ID could add filter clauses. It's only reachable when logged in, but the ID is now required to be a UUID first.

There are now two filters built from a string with outside input; everything else uses the query builder (`.eq`, `.in`), which escapes values:
- `deleteTaskRow` (`lib/task-ops.ts`), shared by the app and MCP's `delete_task`: the ID must be a UUID.
- MCP's `list_tasks` search: `.or('title.ilike."*…*",notes.ilike."*…*"')`. The text is stripped of `% _ , ( ) *` and then quoted the way PostgREST quotes reserved characters (`\` and `"` escaped), so it can't close the value or add a clause. Tested with a search full of reserved characters.

### 6. Mass assignment on undo (Low, fixed)

`restoreTasks` inserted whatever rows the browser sent back. Rows are now filtered to valid UUIDs and a fixed list of task columns.

### 7. CSV formula injection (Low, fixed)

A task titled `=HYPERLINK("http://…")` would become a live formula when the CSV export is opened in Excel or Sheets. Cells starting with `= + - @`, tab or CR are now prefixed with `'`.

### 8. Notification click target (Low, fixed)

The service worker now opens only URLs on the app's own origin, whatever a push payload says.

## Public landing page and booking (added Dec 2026, F-001)

The public page (`/` when signed out, `/today`, `/public`) is the only thing an anonymous visitor can reach, and `bookSlot` (`app/today/book-actions.ts`) is the only server action that runs without a session.

- **What's shown.** The page shows task titles, times, priority and done state for today and the next 13 days. Google events show only as "Busy" and bookings as "Booked": their titles and visitor details are never sent to the page.
- **Captcha.** Every booking needs a captcha, checked on the server:
  - **Cloudflare Turnstile** when `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY` are set. The CSP then allows `https://challenges.cloudflare.com` for script, frame and connect, and nothing else.
  - **Built-in fallback** otherwise:
    - an arithmetic question, HMAC-signed with `SESSION_SECRET`, that expires after 10 minutes;
    - a honeypot field;
    - a 3-second minimum fill time.
    - It stops casual scripts but not a targeted bot, which is why Turnstile is recommended.
  - Each solve can be used for one booking only: `captcha_ref` is unique.
- **IP tracking.**
  - Each booking stores the client IP (first `x-forwarded-for` hop), a salted hash of it and the user agent. The owner sees the IP on Calendar.
  - Limits: 2 bookings per IP per 24 h, 1 upcoming booking per IP, 20 bookings per 24 h globally.
  - 10 failed captchas from one IP lock it out of booking for an hour (`login_attempts` key `book:<hash>`).
- **Validation.**
  - Every input is re-checked on the server: the date (today to +13 days), and that the slot is on the 30-minute grid, inside `BOOKING_HOURS` and still free.
  - Name, email and note have length limits and are stripped of control characters.
  - A unique partial index on `(date, start_min)` stops two visitors from booking the same slot in a race.
- **Storage.** The `bookings` table has RLS on and no policies, like every other table. Cancelling is owner-only (`requireSession()`).

## AI connectors: MCP and OAuth (added Dec 2026, F-002)

AI apps (Claude, ChatGPT, the Gemini app and CLI, Codex, Cursor, VS Code…) reach the tracker through the MCP server at `/api/mcp`. It is protected by a small OAuth 2.1 authorization server for the single owner (`lib/oauth.ts`, `lib/oauth-cimd.ts`, `app/api/oauth/*`, `app/oauth/authorize`).

**Getting access always needs you.**
- An app can identify itself in two ways: by a **Client ID Metadata Document** (its `client_id` is an https URL that serves its own metadata), or by **registering itself** at `/api/oauth/register` (RFC 7591).
- Neither gives it access. Access needs a code, and a code is only made when you press **Allow** on `/oauth/authorize`, which sits behind the login. Nothing is approved automatically: there is no "remember this app" and no silent re-consent.
- The decision is `POST /api/oauth/decide`. It needs the session cookie and an `Origin` equal to the site's own (403 otherwise), and it re-checks the app, the return address and the PKCE challenge rather than trusting the page.

**What the consent page shows, so you can spot an impostor.**
- The app's name, marked as **verified** (it came from the metadata document, whose domain is shown) or as what the app *calls itself* (self-registered).
- The host it returns to, always.
- A warning when a well-known name (Claude, ChatGPT, Gemini, Cursor, VS Code) returns to a host that isn't one of that product's (`lib/oauth-trust.ts`).
- A warning when every return address is on this computer (`localhost`), since any local program could be asking.
- What the app will be able to do, including deleting tasks.

**Codes and tokens.**
- Authorization code with PKCE, S256 only. Codes last 5 minutes and work once (deleted as they are used).
- Access tokens last 1 hour. Refresh tokens last 90 days and are **rotated on every use**, so a replayed refresh token fails.
- Each token is bound to this server's one MCP URL (RFC 8707 `resource`; anything else is `invalid_target`).
- Every authorization response, success or error, carries `iss` (RFC 9207), so an app can't be tricked into sending a code to the wrong server.
- Codes, tokens and client secrets are 256-bit random values stored **only as SHA-256 hashes**, and compared in constant time.

**Revoking.**
- **Every `/api/mcp` call looks its token up in the database.** Disconnect deletes the app, the delete cascades to its tokens, and the app's next call is refused with 401.
- **Disconnect all** removes every app at once.
- Apps can also revoke their own tokens (RFC 7009, `/api/oauth/revoke`). It answers 200 even for an unknown token, so it can't be used to test which tokens exist.
- **Changing `APP_PASSWORD` or `SESSION_SECRET` does not revoke AI apps.** This is deliberate: the browser session and AI tokens are separate, so a routine password change doesn't break scheduled AI tasks, and an attacker who already had the password could simply approve a new app anyway. After a password change or a suspected leak, press **Disconnect all**.

**Abuse limits.**
- Self-registration is the only endpoint where a stranger can create a row. It is limited to 5 per IP per hour and 30 a day overall (`login_attempts`, `oauth:` prefix), and refused while 50 registrations are waiting for approval. Over a limit it answers 429 with `Retry-After`. Unapproved apps are deleted after a day.
- App names are stripped of control characters and capped at 80 characters, so a name stays a label.
- Fetching a metadata document means fetching a URL a stranger chose. The server only accepts `https` URLs with a path and a domain name (no IP addresses), resolves the domain and refuses it if **any** address is private, loopback, link-local, CGNAT, multicast or unique-local, refuses redirects, and stops after 5 seconds or 64 KB. Documents are cached for 5 minutes to 7 days.
- Return addresses must be `https`, or `http` on `localhost`/`127.0.0.1`/`[::1]` for command-line agents (RFC 8252: the port is ignored there, the path is not). Query strings and fragments are refused. An unknown app or an unregistered return address is shown as an error **on the page** and never redirected, so the consent page can't be used as an open redirect.

**One issuer, one host.** AI apps compare the issuer character for character. It comes from `APP_URL` (or Vercel's production URL). Every OAuth route, the consent page and `/api/mcp` answer **404 `wrong_host`** on any other host, so a preview deployment can't issue tokens under the production name.

**What AI apps can and can't see.**
- The tools read and change only your own records: tasks, habits, goals, milestones, journal, the Mood tracker, and the AI activity log.
- They **never read bookings** (visitors' names, emails and notes) **or Google Calendar event titles**. Text written by other people would land in the AI's context, where it could carry instructions (prompt injection). The rule is written at the top of `lib/mcp.ts`.
- Every change an app makes is logged with the app's name (`agent_activity`, kept 90 days) and shown under Settings → AI connections.
- Each tool says whether it is read-only, destructive or idempotent, and the server tells the AI to confirm before deleting tasks or making bulk changes. `move_overdue_to_today` returns the previous dates so it can be put back.
- **Once an app is connected, your tracker data goes to that app's provider** (Anthropic, OpenAI, Google…) under their terms.

**CORS.** The OAuth documents and `/api/mcp` allow any origin, because AI apps call them from their own web pages and servers. None of them reads a cookie or allows credentials.

**Popup sign-in (COOP).** Claude and ChatGPT open the sign-in in a popup, and `Cross-Origin-Opener-Policy: same-origin` cuts the link back to the app, which can leave it waiting forever. So `/login` and `/oauth/*` send `unsafe-none`. Those two pages still can't be framed (`X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`), embed nothing third-party and hold no data beyond the form. The cost is that the opening window keeps a handle to them (it could navigate them, but not read them). Every other page keeps `same-origin`.

## Things checked and found fine

- **Server actions:** every exported action calls `requireSession()` (`logout` doesn't need to). Next.js rejects server action calls whose `Origin` doesn't match the host, and the session cookie is `SameSite=Lax`, `HttpOnly` and `Secure` in production.
- **JWT handling:**
  - The algorithm is pinned to HS256.
  - `alg=none`, tokens signed with the wrong key, and garbage tokens are all rejected (tested).
  - `SESSION_SECRET` must be at least 32 characters.
- **Credential comparison:** constant-time (`timingSafeEqual` on hashes), and the same error message for a wrong ID or a wrong password.
- **XSS:** React escapes all output, and there is no `dangerouslySetInnerHTML`, `eval` or `new Function`. The CSP is a second layer.
- **Cron endpoint:**
  - Excluded from the login check, but it requires `Authorization: Bearer CRON_SECRET`, compared in constant time.
  - It returns 401 when the secret is missing or wrong (tested), and it is disabled entirely if `CRON_SECRET` is unset.
  - Reminders are claimed atomically, so two overlapping runs can't double-send.
- **Export endpoint:** checks the session itself; the table name comes from an allow-list.
- **Supabase:** RLS is on with no policies, so the `anon` key is useless. The service-role key is in `server-only` code.
- **Google Calendar:** the iCal URL is only read on the server and never appears in error messages or the browser.
- **Input validation:**
  - Dates, times, priorities, statuses, repeat rules (rebuilt from a parsed rule, max 200 characters), reminder offsets and push subscriptions are all validated server-side.
  - Text is length-limited.
- **Regex denial of service:** the quick-add parser was probed with long backtracking inputs and stayed under 5 ms.
- **Dependencies:** `npm audit` reports 0 known vulnerabilities (5 Dec 2026).

## Remaining risks (accepted or for later)

1. **One factor.** Login is an ID and password only. A long random password is the main protection. Settings warns if it's under 12 characters. Adding TOTP (an authenticator app) would be the next step.
2. **Your other accounts are the real perimeter.** Anyone who gets into your Vercel, Supabase or GitHub account gets everything. Turn on two-factor authentication on all three.
3. **Lockout as denial of service.** An attacker with many IPs can trigger the 15-minute global lock and keep you out briefly. This is accepted, because the alternative is unlimited guessing.
4. **IP detection.** The per-IP key trusts `x-forwarded-for`, which Vercel sets. If you host somewhere else, make sure your proxy overwrites that header.
5. **CSP allows inline scripts.** Next.js needs this for hydration unless nonces are set up. All other sources are locked to `'self'`.
6. **Offline copies.** The service worker keeps the pages you opened in the device's cache. They're cleared when the login page loads (on sign-out or session expiry). Don't use "Remember me" on shared devices.
7. **No per-device sign-out.** Changing `APP_PASSWORD` or `SESSION_SECRET` signs out everything. Sessions last 12 hours, or 30 days with "Remember me".
8. **The iCal "secret address"** is a bearer link. If it leaks, reset it in Google Calendar settings and update the env var.
9. **Stored IP addresses.** Bookings keep visitors' raw IPs and emails, which is personal data. Cancelled bookings are kept for the record; delete old rows from Supabase if you don't need them.
10. **Backups.** Supabase's free plan has no point-in-time recovery. Use Settings → Export regularly.
11. **AI apps can change and delete data.** A connected app has the same reach over tasks, habits, goals and journal as you do in the app, and an AI can be talked into things. Every change is logged with the app's name; disconnect anything you don't recognise. Read-only access for AI apps isn't offered yet.
12. **Open registration.** Anyone can register an app (limited per IP, per day and by pending count, and cleaned up after a day), though none of them gets access without your Allow. The metadata-document path needs no registration at all and is what Claude and ChatGPT use.
13. **Metadata-document DNS rebinding.** The domain is checked before the fetch, but `fetch` looks it up again, so a domain that changes its answer in between could slip through. Accepted: a Vercel function has no private network to reach, redirects are refused and the body is capped.
14. **Changing `APP_URL`'s host** breaks every connected app's discovery. Press **Disconnect all** and reconnect them.

## Launch checklist

- [ ] Long random `APP_PASSWORD` (16+ characters) and `SESSION_SECRET` (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- [ ] Re-run `supabase/schema.sql` (adds `login_attempts`)
- [ ] Secrets only in Vercel → Settings → Environment Variables. Never commit `.env`.
- [ ] Two-factor auth on Vercel, Supabase, GitHub and Google
- [ ] Never prefix the service-role key with `NEXT_PUBLIC_`
- [ ] Your own `VAPID_*` keys (`npm run vapid`) and a random `CRON_SECRET`
- [ ] Custom domain on HTTPS (Vercel does this automatically)
- [ ] Run `npm audit` before each deploy
- [ ] Set `APP_URL` to the public URL (no trailing slash) before connecting any AI app, and re-run `supabase/schema.sql` (adds the OAuth tables)
- [ ] After changing your password, or if you suspect a leak: Settings → AI connections → **Disconnect all**
