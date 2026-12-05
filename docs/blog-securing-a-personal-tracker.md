# I security-reviewed my own personal tracker before launch. Here's what I found.

*A one-user app still holds your whole life: tasks, goals, habits and a journal. Before putting mine on the internet, I attacked it. Eight issues turned up, and one of them was serious.*

---

## The app

It's a personal tracker with tasks, a calendar that reads my Google Calendar, goals, habits, a growth dashboard and push reminders. It runs on **Next.js** on **Vercel**, with **Supabase** as the database. I wanted the setup to be minimal, so there's no user system. There's one ID and one password, both stored as environment variables. Log in, get a signed cookie, done.

"It's only me using it" is exactly the thinking that gets personal projects hurt. The URL is public. Bots scan Vercel subdomains. And the data is the most personal kind there is.

So before launch I did a proper review:
- Read every route and server action.
- Wrote down what an attacker would want.
- Ran scripted attacks against a production build.

## Start with what you're protecting

The list was short and sobering:

- **The database.** Years of tasks, habits and journal entries.
- **The keys.** The Supabase service-role key can read and write everything. There's also the session-signing secret, and the "secret address" of my Google Calendar.
- **My logged-in browser.** Anything that can act through my cookie is as good as me.

Next, the attackers:
- A random person or bot on the internet.
- A malicious site I visit while logged in.
- Someone who briefly gets hold of my session cookie.

## What was already right

Some decisions held up well, and they're worth copying:

- **The browser never talks to the database.** Every query runs on the server with the service-role key. That key lives in a `server-only` module, so the build fails if it's ever imported into client code.
- **Row Level Security is on for every table, with zero policies.** The public Supabase key, the one that's "safe to expose", can read nothing at all. If you aren't using Supabase Auth, this is the simplest safe setting.
- **Every request is checked twice.** A proxy guards every route, and every server action calls `requireSession()` again before touching data. If one layer is misconfigured, the other still holds.
- **JWTs with the algorithm pinned.** I forged tokens with `alg: none`, with the wrong key, and with garbage. All were rejected.
- **No string-built SQL.** All but one query used the query builder, which escapes values. (I'll come back to the one.)

## The serious one: my rate limiting was a costume

After a wrong password, my login form showed a countdown: 3 seconds, then 6, then 9. It looked like brute-force protection.

It wasn't. The attempt counter lived in the **form's state in the browser**. Each submission sent the previous state to the server, and the server trusted it. A script calling the login endpoint directly just sends "attempt 0" forever. The only real cost was an 800 ms delay per request, and parallel requests made that irrelevant.

**Lesson: any limit the client can reset isn't a limit.**

The second trap is specific to serverless. My first instinct was an in-memory counter on the server. But on Vercel, every request may land on a different short-lived instance, each with its own memory. The counter has to live somewhere shared.

The fix stores failed attempts in a small Supabase table:

- **Per IP:** five free attempts. Then the IP is locked for 1, 2, 4… minutes, up to an hour.
- **Globally:** more than 100 failures in 15 minutes locks all logins for 15 minutes. That catches attacks spread across many IPs.
- **While locked, the password isn't even checked.** A locked attacker learns nothing, not even "that one was right".

I then ran the attack. After five scripted guesses, reloading the page didn't help, and the *correct* password was refused until the lock expired. That's the behaviour you want.

## The sneaky one: my password was hiding in my cookie

To make "change the password and every device logs out" work, I put a fingerprint of the credentials into the session token: a SHA-256 of ID + password.

Here's the catch: **JWTs aren't encrypted.** The payload is just base64. Anyone who got hold of one of my cookies could read that hash and crack my password offline, as fast as their GPU allows, with no rate limit at all. That could happen through a synced browser profile, a backup or a shared computer.

The fix is one line of intent: make the fingerprint an **HMAC keyed with the server's secret**. It still changes when the password changes, but without the secret it's just noise.

**Lesson: treat everything in a JWT payload as public.**

## The headers I forgot

The app sent no security headers at all. That meant:

- **Clickjacking was possible.** A hostile page could load my app in an invisible frame and trick me into clicking "Delete" or "Move all to today".
- **Nothing limited where scripts could load from.**
- **Nothing forced HTTPS** on repeat visits.

The fix lives in `next.config.ts`:
- **No framing:** `X-Frame-Options: DENY` and `frame-ancestors 'none'`.
- **A Content-Security-Policy that allows only my own origin.** This turned out to be easy, because the browser never needs a third-party origin: Supabase, Google Calendar and push are all reached from the server.
- **The usual set:** HSTS, `nosniff`, a same-origin referrer policy and a restrictive permissions policy.

Then I ran the whole app on a production build, every page plus quick add and the service worker, and checked for CSP violations. There were none.

## The small ones that add up

- **Open redirect.** `/login?next=` accepted anything that "starts with `/` but not `//`". Browsers quietly remove tabs from URLs, so `/<tab>/evil.example` can become `//evil.example`. Now the value is parsed with `new URL()`, and it's accepted only if the origin stays the same.
- **One string-built filter.** The single query I built by hand put a task ID into a PostgREST filter string. It's only reachable when logged in, but an unvalidated ID could add clauses. It now must be a UUID.
- **Mass assignment on Undo.** "Undo delete" re-inserted whatever row the browser sent back. Now only known columns get through.
- **Spreadsheet formulas.** A task titled `=HYPERLINK(...)` became a live formula when I opened my CSV export in a spreadsheet app. Cells that start with `=`, `+`, `-` or `@` are now prefixed with `'`.
- **Notification clicks** now only ever open pages of the app itself.

## What I deliberately left alone

A security review should end with an honest list, not a clean bill of health.

- **One factor.** An ID and a password. The real protection is a long random password; Settings now warns if it's short. TOTP is next on the list.
- **My cloud accounts are the true perimeter.** Whoever owns my Vercel, Supabase or GitHub account owns the app. Two-factor authentication on all three matters more than anything in this post.
- **A lockout can lock *me* out.** Someone with many IPs could trigger the global lock for 15 minutes. I'll take that over unlimited guessing.
- **Inline scripts are allowed by the CSP.** Next.js needs them for hydration unless you set up nonces. Everything else is locked down.
- **Offline copies.** The installable app keeps the pages you've opened in the device's cache. They're wiped at sign-out, but a shared device is still a shared device.

## The checklist I'd give anyone shipping a "just for me" app

1. **Rate-limit on the server, in shared storage.** Not in the browser, and not in serverless memory.
2. **Treat JWT payloads as public.** Put nothing in them you wouldn't print.
3. **Keep the database off the browser.** Enable RLS with no policies if you don't use Supabase Auth.
4. **Check the session again in every server action,** even behind middleware.
5. **Add security headers.** `frame-ancestors 'none'` alone kills a whole class of attacks.
6. **Validate redirects with a URL parser,** not string prefixes.
7. **Escape exports** for the spreadsheet apps they'll be opened in.
8. **Turn on 2FA everywhere** your secrets live.
9. **Attack your own build before launch.** Every fix above was confirmed by a script that tried the attack again.

The whole review took an afternoon. The brute-force hole alone made it worth it. It looked protected, which is the most dangerous state a security feature can be in.
