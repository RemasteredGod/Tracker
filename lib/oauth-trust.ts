import { isLoopbackHost } from "./oauth";

/*
 * `client_name` is whatever the app calls itself, so anything can call itself
 * "Claude". The consent page therefore always shows the host it returns to,
 * and warns when a well-known name does not match one of that product's known
 * hosts. This never blocks a connection: you decide. A CLI agent legitimately
 * returns to loopback, so loopback satisfies every name.
 */

interface KnownApp {
  label: string;
  pattern: RegExp;
  hosts: string[];
}

const KNOWN_APPS: KnownApp[] = [
  { label: "Claude", pattern: /\bclaude\b|\banthropic\b/i, hosts: ["claude.ai", "claude.com", "anthropic.com"] },
  { label: "ChatGPT", pattern: /\bchat\s?gpt\b|\bopenai\b/i, hosts: ["chatgpt.com", "openai.com"] },
  { label: "Gemini", pattern: /\bgemini\b|\bgoogle\b/i, hosts: ["gemini.google.com", "google.com", "googleusercontent.com"] },
  { label: "Cursor", pattern: /\bcursor\b/i, hosts: ["cursor.com", "cursor.sh"] },
  { label: "VS Code", pattern: /\bvs\s?code\b|\bvisual studio\b/i, hosts: ["vscode.dev", "github.dev", "github.com"] },
];

const hostMatches = (host: string, known: string) => host === known || host.endsWith(`.${known}`);

/**
 * A warning for the consent page when the claimed name belongs to a product
 * we know and the return host isn't one of that product's, or null.
 */
export function nameHostWarning(claimedName: string, returnHost: string): string | null {
  const host = returnHost.toLowerCase().replace(/:\d+$/, "");
  if (isLoopbackHost(host)) return null;
  const app = KNOWN_APPS.find((a) => a.pattern.test(claimedName));
  if (!app) return null;
  if (app.hosts.some((k) => hostMatches(host, k))) return null;
  return `This app calls itself “${claimedName}”, but it returns to ${returnHost}, which isn't one of ${app.label}'s addresses. Only continue if you started this.`;
}

/** True when every registered return address is a local one (any local process could claim it). */
export function allLoopback(uris: string[]): boolean {
  if (!uris.length) return false;
  return uris.every((u) => {
    try {
      return isLoopbackHost(new URL(u).hostname);
    } catch {
      return false;
    }
  });
}
