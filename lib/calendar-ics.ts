import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { checkIcsUrl, isPrivateIp } from "./ics-url";

/**
 * Downloads a customer's iCal link safely: https only, every address the name resolves to must be public,
 * redirects are followed by hand (max 3) and checked again, with a time and a size limit.
 *
 * shortcut: the name is resolved here and again by fetch(), so a DNS answer that changes between the two
 * (rebinding) could slip through. Pin the resolved address with a custom undici dispatcher if that is a concern.
 */

export class IcsError extends Error {}

const TIMEOUT_MS = 8000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

async function assertPublic(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return; // already checked by checkIcsUrl
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new IcsError("That address could not be found.");
  }
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new IcsError("That address is not a public calendar server.");
}

/** The text of the calendar at `link`. Throws IcsError with a message that is safe to show the customer. */
export async function fetchIcsText(link: string): Promise<string> {
  const first = checkIcsUrl(link);
  if (!first.ok) throw new IcsError(first.error);
  let url = first.url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        headers: { accept: "text/calendar, text/plain;q=0.8, */*;q=0.1", "user-agent": "Yearlong-calendar-reader" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new IcsError("The calendar link did not answer in time.");
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!loc) throw new IcsError("The calendar link redirected nowhere.");
      let next: URL;
      try { next = new URL(loc, url); } catch { throw new IcsError("The calendar link redirected somewhere invalid."); }
      const checked = checkIcsUrl(next.href);
      if (!checked.ok) throw new IcsError(checked.error);
      url = checked.url;
      continue;
    }
    if (res.status === 404 || res.status === 410) throw new IcsError("That calendar link no longer exists.");
    if (res.status === 401 || res.status === 403) throw new IcsError("The calendar server refused the link. Is it still shared?");
    if (!res.ok) throw new IcsError(`The calendar server answered ${res.status}.`);

    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BYTES) throw new IcsError("That calendar file is too large.");
    const reader = res.body?.getReader();
    if (!reader) throw new IcsError("The calendar link sent nothing.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel().catch(() => {});
          throw new IcsError("That calendar file is too large.");
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof IcsError) throw e;
      throw new IcsError("The calendar download was interrupted.");
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw new IcsError("That link is not a calendar (.ics) file.");
    return text;
  }
  throw new IcsError("The calendar link redirected too many times.");
}
