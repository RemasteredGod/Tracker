#!/usr/bin/env node
/*
 * Prints a valid `tracker_session` cookie for a local dev server, so the
 * OAuth round trip can be scripted:
 *
 *   node scripts/dev-session-cookie.mjs            # reads .env.local
 *   node scripts/dev-session-cookie.mjs --env .env.test
 *
 * It recomputes the same HMAC credential fingerprint lib/session.ts signs
 * into the JWT, so the token is accepted by the real session check and stops
 * working the moment APP_USER_ID or APP_PASSWORD changes.
 *
 * Local testing only: never run this against production credentials.
 */
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { SignJWT } from "jose";

const args = process.argv.slice(2);
const envFile = args.includes("--env") ? args[args.indexOf("--env") + 1] : ".env.local";
const remember = !args.includes("--short");

function loadEnv(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
    if (!m) continue;
    const value = m[2].trim().replace(/^["'](.*)["']$/, "$1");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

loadEnv(envFile);

const secret = process.env.SESSION_SECRET ?? "";
if (secret.length < 32) {
  console.error("SESSION_SECRET must be set to at least 32 characters (checked env and " + envFile + ").");
  process.exit(1);
}

const material = `fingerprint|${process.env.APP_USER_ID ?? ""}\u0000${process.env.APP_PASSWORD ?? ""}`;
const fingerprint = createHmac("sha256", Buffer.from(secret, "utf8")).update(material).digest("hex").slice(0, 32);

const maxAge = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
const token = await new SignJWT({ v: fingerprint })
  .setProtectedHeader({ alg: "HS256" })
  .setSubject("owner")
  .setIssuedAt()
  .setExpirationTime(Math.floor(Date.now() / 1000) + maxAge)
  .sign(new TextEncoder().encode(secret));

process.stdout.write(`tracker_session=${token}\n`);
