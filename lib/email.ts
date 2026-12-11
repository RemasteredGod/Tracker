import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Transactional email over SMTP: by default the GoDaddy Professional Email
 * (Titan) mailbox, so messages come from ashutosh@useyearlong.com and appear
 * in its Sent folder. Moving to another provider is only a change of env vars.
 *
 *   SMTP_HOST      smtpout.secureserver.net (default)
 *   SMTP_PORT      465 (default; implicit TLS)
 *   SMTP_USER      ashutosh@useyearlong.com
 *   SMTP_PASSWORD  the mailbox password
 *   EMAIL_FROM     "Ashutosh from Yearlong <ashutosh@useyearlong.com>" (default: SMTP_USER)
 *
 * Without SMTP_USER and SMTP_PASSWORD nothing is sent: outside production the
 * message is printed to the server log, so links can be tested locally.
 */

let transport: Transporter | null = null;

export function emailConfigured(): boolean {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD);
}

function transporter(): Transporter {
  if (transport) return transport;
  const port = Number(process.env.SMTP_PORT?.trim() || 465);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim() || "smtpout.secureserver.net",
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: process.env.SMTP_USER!.trim(), pass: process.env.SMTP_PASSWORD! },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transport;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Sends one message. Throws on failure; callers decide whether that should fail the request. */
export async function sendMail(mail: Mail): Promise<void> {
  if (!emailConfigured()) {
    if (process.env.NODE_ENV === "production") throw new Error("Email isn't configured: set SMTP_USER and SMTP_PASSWORD.");
    console.log(`\n[email not configured, not sent]\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    return;
  }
  const from = process.env.EMAIL_FROM?.trim() || process.env.SMTP_USER!.trim();
  await transporter().sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
}

/** Absolute base URL for links in emails. Fixed by config, never taken from the request's Host header. */
export function siteUrl(): string {
  const configured = process.env.SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  return process.env.NODE_ENV === "production" ? "https://www.useyearlong.com" : "http://localhost:3000";
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A plain, single-button email in Yearlong's colours. */
function layout(opts: { greeting: string; lines: string[]; button: string; url: string; footer: string }): { text: string; html: string } {
  const text = [opts.greeting, "", ...opts.lines, "", `${opts.button}: ${opts.url}`, "", opts.footer, "", "Ashutosh, Yearlong", siteUrl()].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#F2F2EF;font-family:Arial,Helvetica,sans-serif;color:#141414">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F2EF;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;padding:32px 28px">
<tr><td style="font-weight:900;letter-spacing:.04em;text-transform:uppercase;font-size:14px;color:#1D3FA6;padding-bottom:18px">Yearlong</td></tr>
<tr><td style="font-size:16px;line-height:1.55">
<p style="margin:0 0 14px">${escape(opts.greeting)}</p>
${opts.lines.map((l) => `<p style="margin:0 0 14px">${escape(l)}</p>`).join("\n")}
<p style="margin:22px 0"><a href="${escape(opts.url)}" style="display:inline-block;background:#141414;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:10px">${escape(opts.button)}</a></p>
<p style="margin:0 0 14px;font-size:13px;color:#6E6A63">Or paste this link into your browser:<br><span style="word-break:break-all">${escape(opts.url)}</span></p>
<p style="margin:18px 0 0;font-size:13px;color:#6E6A63">${escape(opts.footer)}</p>
<p style="margin:18px 0 0">Ashutosh, Yearlong</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}

export function verifyEmail(to: string, name: string | null, token: string): Mail {
  const url = `${siteUrl()}/verify?token=${encodeURIComponent(token)}`;
  return {
    to,
    subject: "Confirm your email for Yearlong",
    ...layout({
      greeting: name ? `Hi ${name},` : "Hi,",
      lines: ["Thanks for creating your Yearlong account. Please confirm this is your email address."],
      button: "Confirm email",
      url,
      footer: "The link works for 24 hours. If you didn't sign up for Yearlong, ignore this email.",
    }),
  };
}

export function resetEmail(to: string, name: string | null, token: string): Mail {
  const url = `${siteUrl()}/reset?token=${encodeURIComponent(token)}`;
  return {
    to,
    subject: "Reset your Yearlong password",
    ...layout({
      greeting: name ? `Hi ${name},` : "Hi,",
      lines: ["Someone asked to reset the password for your Yearlong account. If it was you, choose a new password here."],
      button: "Choose a new password",
      url,
      footer: "The link works for 1 hour and only once. If you didn't ask for this, ignore this email: your password stays the same.",
    }),
  };
}

function money(amount: string | null, currency: string | null): string | null {
  if (amount === null || !currency) return null;
  const zeroDecimal = ["JPY", "KRW", "VND", "CLP"].includes(currency);
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(Number(amount) / (zeroDecimal ? 1 : 100));
}

function longDate(iso: string | null): string | null {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
}

/** Sent once after the first payment for a subscription (see sendOrderConfirmation in lib/paddle.ts). */
export function orderConfirmationEmail(
  to: string,
  name: string | null,
  order: { amount: string | null; currency: string | null; paidAt: string | null; nextBilledAt: string | null },
): Mail {
  const first = name?.trim().split(/\s+/)[0] || null;
  const paid = money(order.amount, order.currency);
  const paidOn = longDate(order.paidAt);
  const renews = longDate(order.nextBilledAt);
  const lines = [
    `You're registered for Yearlong 2027. Thank you for joining this early: it genuinely means a lot.`,
    ...(paid && paidOn ? [`You paid ${paid} on ${paidOn}.${order.amount === "0" ? " (A discount covered the full price.)" : ""}`] : []),
    `As a founding runner you keep the $20.27 early-bird price every year you stay${renews ? `. Your next renewal is on ${renews}, and you can cancel any time from your account` : ""}.`,
    `Yearlong is open for you right now, on your phone or computer: the button below takes you straight in. Set up a habit or two and one goal, and connect your AI assistant from Settings if you use one.`,
    `What's live and what's coming next is at ${siteUrl()}/plan. I'll write again as each new part opens up.`,
    `If anything is unclear, or there's something you'd love Yearlong to do, just reply to this email. It comes straight to me.`,
  ];
  return {
    to,
    subject: first ? `${first}, you're registered for Yearlong 2027` : "You're registered for Yearlong 2027",
    ...layout({
      greeting: first ? `Hi ${first},` : "Hi,",
      lines,
      button: "Open Yearlong",
      url: `${siteUrl()}/`,
      footer: "Paddle handles payments for Yearlong and has emailed your receipt separately.",
    }),
  };
}
