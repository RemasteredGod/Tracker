import { isIP } from "node:net";

/**
 * Checks for a calendar subscription link a customer pastes. Pure functions (no I/O) so they can be tested;
 * the fetch itself, with DNS and redirect checks, is in calendar-ics.ts.
 *
 * Only https and webcal(s) links are accepted, on port 443, with no user:password part, and never to a
 * private, loopback or link-local address (SSRF: the server must not be made to read its own network).
 */

export const MAX_ICS_URL_LENGTH = 2048;

/** True for an IPv4 or IPv6 address that is not a normal public internet address. Anything unparsable counts as private. */
export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return isPrivateV4(ip.split(".").map(Number));
  if (kind === 6) return isPrivateV6(ip.toLowerCase());
  return true;
}

function isPrivateV4([a, b, c]: number[]): boolean {
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||     // carrier-grade NAT
    (a === 169 && b === 254) ||                // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||   // benchmarking
    a >= 224                                   // multicast, reserved, broadcast
  );
}

function isPrivateV6(ip: string): boolean {
  // IPv4 inside IPv6: ::ffff:a.b.c.d, ::ffff:7f00:1, 64:ff9b::a.b.c.d (NAT64)
  const dotted = ip.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return isPrivateV4(dotted[1].split(".").map(Number));
  const groups = expandV6(ip);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  if (groups.every((g) => g === 0)) return true;                                   // ::
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true; // ::1
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
    return isPrivateV4([g6 >> 8, g6 & 255, g7 >> 8, g7 & 255]);                    // ::ffff:7f00:1 and ::7f00:1
  }
  if (g0 === 0x64 && g1 === 0xff9b) return true;                                   // NAT64
  if ((g0 & 0xfe00) === 0xfc00) return true;                                       // fc00::/7 unique local
  if ((g0 & 0xffc0) === 0xfe80) return true;                                       // fe80::/10 link-local
  if ((g0 & 0xff00) === 0xff00) return true;                                       // multicast
  if (g0 === 0x2001 && g1 === 0x0db8) return true;                                 // documentation
  return false;
}

function expandV6(ip: string): number[] | null {
  const noZone = ip.split("%")[0];
  const halves = noZone.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : fill < 0) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  const nums = all.map((g) => parseInt(g, 16));
  return nums.length === 8 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? nums : null;
}

/** Host names that are never public, whatever DNS says. */
function blockedHostname(host: string): boolean {
  return (
    host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
    host.endsWith(".lan") || host.endsWith(".home.arpa") || host.endsWith(".intranet") || !host.includes(".")
  );
}

export type IcsUrlCheck = { ok: true; url: URL } | { ok: false; error: string };

/** Checks the text of a pasted link. webcal:// is read as https://. Does not look anything up in DNS. */
export function checkIcsUrl(input: string): IcsUrlCheck {
  const text = input.trim();
  if (!text) return { ok: false, error: "Paste a calendar link." };
  if (text.length > MAX_ICS_URL_LENGTH) return { ok: false, error: "That link is too long." };

  const swapped = text.replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(swapped);
  } catch {
    return { ok: false, error: "That doesn't look like a link." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Use a link that starts with https:// or webcal://." };
  if (url.username || url.password) return { ok: false, error: "Links with a user name or password aren't supported." };
  if (url.port && url.port !== "443") return { ok: false, error: "Only the standard secure port is supported." };

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isIP(host)) {
    if (isPrivateIp(host)) return { ok: false, error: "That address is not a public calendar server." };
  } else if (blockedHostname(host)) {
    return { ok: false, error: "That address is not a public calendar server." };
  }
  return { ok: true, url };
}
