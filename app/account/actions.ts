"use server";

import { redirect } from "next/navigation";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  createAccount,
  currentAccount,
  dummyPasswordHash,
  endAccountSession,
  findAccountByEmail,
  normalizeEmail,
  signInLimiter,
  signUpLimiter,
  startAccountSession,
  touchLogin,
  verifyPassword,
} from "@/lib/accounts";
import { registrationFor, startCheckout, syncFromPaddle, type CheckoutStart } from "@/lib/paddle";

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

  const account = await createAccount(email, password, name || null);
  if (!account) return { error: "An account with this email already exists. Sign in instead.", ...echo };
  await limit.hit();

  await startAccountSession(account.id);
  redirect("/account");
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
  await startAccountSession(account.id);
  redirect("/account");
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
