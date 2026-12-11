"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  createAccount,
  currentAccount,
  dummyPasswordHash,
  endAccountSession,
  findAccountByEmail,
  forgotIpLimiter,
  issueToken,
  mailLimiter,
  normalizeEmail,
  setPassword,
  signInLimiter,
  signUpLimiter,
  startAccountSession,
  consumeToken,
  getAccount,
  markEmailVerified,
  touchLogin,
  verifyPassword,
} from "@/lib/accounts";
import { resetEmail, sendMail, verifyEmail } from "@/lib/email";
import { hasAccess, validTimeZone } from "@/lib/tenant";
import { billingPortalUrl, registrationFor, startCheckout, syncFromPaddle, type CheckoutStart } from "@/lib/paddle";

export interface FormState {
  error: string | null;
  email?: string;
  name?: string;
}

function waitText(seconds: number): string {
  return seconds >= 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`;
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const rawEmail = String(formData.get("email") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const password = String(formData.get("password") ?? "");
  const echo = { email: rawEmail, name };

  const email = normalizeEmail(rawEmail);
  if (!email) return { error: "Enter a valid email address.", ...echo };
  if (password.length < PASSWORD_MIN) return { error: `Use at least ${PASSWORD_MIN} characters for your password.`, ...echo };
  if (password.length > PASSWORD_MAX) return { error: `Use at most ${PASSWORD_MAX} characters for your password.`, ...echo };

  const limit = await signUpLimiter();
  const wait = limit.check();
  if (wait) return { error: `Too many new accounts from this network. Try again in ${waitText(wait)}.`, ...echo };

  const tz = String(formData.get("tz") ?? "");
  const account = await createAccount(email, password, name || null, validTimeZone(tz) ? tz : null);
  if (!account) return { error: "An account with this email already exists. Sign in instead.", ...echo };
  await limit.hit();

  await startAccountSession(account.id, account.session_version);
  // The account exists either way; a failed email can be re-sent from /account.
  await sendVerification(account).catch((err) => console.error("signUp: confirmation email failed", err));
  redirect("/account");
}

/** Emails a fresh confirmation link. */
async function sendVerification(account: { id: string; email: string; name: string | null }): Promise<void> {
  const token = await issueToken(account.id, "verify");
  await sendMail(verifyEmail(account.email, account.name, token));
}

/** A same-site path to go back to after signing in; anything else becomes "/". */
function safeNext(raw: unknown): string {
  const next = typeof raw === "string" ? raw : "";
  return /^\/(?![\/\\])[^\s]*$/.test(next) && next.length <= 500 ? next : "/";
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const rawEmail = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const echo = { email: rawEmail };

  const limit = await signInLimiter();
  const wait = limit.check();
  if (wait) return { error: `Too many wrong attempts from this network. Try again in ${waitText(wait)}.`, ...echo };

  const email = normalizeEmail(rawEmail);
  const account = email ? await findAccountByEmail(email) : null;
  // Always run one hash comparison so a missing account takes as long as a wrong password.
  const ok = await verifyPassword(password, account?.password_hash ?? (await dummyPasswordHash()));
  if (!account || !ok) {
    const locked = await limit.hit();
    if (locked) return { error: `Too many wrong attempts from this network. Try again in ${waitText(locked)}.`, ...echo };
    return { error: "Wrong email or password.", ...echo };
  }

  await touchLogin(account.id);
  await startAccountSession(account.id, account.session_version);
  // Paid: straight into the app (or back to where they were going). Not yet: to /account to pay.
  redirect((await hasAccess(account.id)) ? safeNext(formData.get("next")) : "/account");
}

export async function signOut(): Promise<void> {
  await endAccountSession();
  redirect("/signin");
}

export type CheckoutResult = { ok: true; checkout: CheckoutStart } | { ok: false; error: string };

/** Creates the Paddle transaction for the signed-in account; the browser then opens checkout for it. */
export async function beginCheckout(): Promise<CheckoutResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Your session has ended. Sign in again." };
  if (await registrationFor(account.id)) return { ok: false, error: "You're already registered for 2027." };
  try {
    // Ask Paddle too: a payment whose webhook hasn't arrived yet must not be charged twice.
    if (await syncFromPaddle(account)) return { ok: false, error: "You're already registered for 2027. Refresh the page." };
  } catch (err) {
    console.error("beginCheckout: Paddle check failed", err);
    return { ok: false, error: "We couldn't check your payment status. Please try again in a minute." };
  }
  try {
    return { ok: true, checkout: await startCheckout(account) };
  } catch (err) {
    console.error("beginCheckout", err);
    return { ok: false, error: "Checkout couldn't start. Please try again in a minute." };
  }
}

// ── Email confirmation and password reset ───────────────────────────

export interface NoticeState {
  error: string | null;
  done?: boolean;
}

/** "Resend confirmation email" on /account. */
export async function resendVerification(_prev: NoticeState): Promise<NoticeState> {
  const account = await currentAccount();
  if (!account) return { error: "Your session has ended. Sign in again." };
  if (account.email_verified_at) return { error: null, done: true };
  const limit = await mailLimiter(account.email);
  const wait = limit.check();
  if (wait) return { error: `We just sent one. You can ask again in ${waitText(wait)}.` };
  await limit.hit();
  try {
    await sendVerification(account);
  } catch (err) {
    console.error("resendVerification", err);
    return { error: "The email couldn't be sent. Please try again in a few minutes." };
  }
  return { error: null, done: true };
}

/**
 * /forgot. Always answers the same way, whether or not the email has an
 * account, so the form can't be used to find out who is registered.
 */
export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const rawEmail = String(formData.get("email") ?? "");
  const email = normalizeEmail(rawEmail);
  if (!email) return { error: "Enter a valid email address.", email: rawEmail };

  const ipLimit = await forgotIpLimiter();
  const wait = ipLimit.check();
  if (wait) return { error: `Too many requests from this network. Try again in ${waitText(wait)}.`, email: rawEmail };
  await ipLimit.hit();

  // After the response, so it takes the same time whether or not the account exists.
  // Best effort: if it fails, the customer just asks again.
  const perEmail = await mailLimiter(email);
  after(async () => {
    try {
      const account = await findAccountByEmail(email);
      if (!account || perEmail.check()) return;
      await perEmail.hit();
      const token = await issueToken(account.id, "reset");
      await sendMail(resetEmail(account.email, account.name, token));
    } catch (err) {
      console.error("requestPasswordReset: email failed", err);
    }
  });
  redirect("/forgot?sent=1");
}

/** /reset: sets the new password, ends other sessions and signs this browser in. */
export async function resetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < PASSWORD_MIN) return { error: `Use at least ${PASSWORD_MIN} characters for your password.` };
  if (password.length > PASSWORD_MAX) return { error: `Use at most ${PASSWORD_MAX} characters for your password.` };
  if (password !== confirm) return { error: "The two passwords don't match." };

  const accountId = await consumeToken(token, "reset");
  if (!accountId) return { error: "This reset link has expired or was already used. Ask for a new one." };
  const sessionVersion = await setPassword(accountId, password);
  // Following the emailed link proves the address, so it counts as confirmed.
  await markEmailVerified(accountId);
  const account = await getAccount(accountId);
  if (account) await startAccountSession(account.id, sessionVersion);
  redirect("/account?reset=1");
}

/** Opens Paddle's customer portal for the signed-in customer: receipts, card, cancel renewal. */
export async function openBillingPortal(): Promise<void> {
  const account = await currentAccount();
  if (!account) redirect("/signin");
  if (!account.paddle_customer_id) redirect("/account");
  const reg = await registrationFor(account.id);
  let url: string;
  try {
    url = await billingPortalUrl(account.paddle_customer_id, reg ? [reg.subscription_id] : []);
  } catch (err) {
    console.error("billing portal failed", err);
    redirect("/account?portal=failed");
  }
  redirect(url);
}
