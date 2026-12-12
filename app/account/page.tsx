import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountShell, primaryButtonClass } from "@/components/account/shell";
import { PayButton, WaitForPayment } from "@/components/account/pay";
import { VerifyNotice } from "@/components/account/verify-notice";
import { currentAccount } from "@/lib/accounts";
import { checkoutConfigured, registrationFor, syncFromPaddle } from "@/lib/paddle";
import { hasAccess } from "@/lib/tenant";
import { openBillingPortal, signOut } from "./actions";

export const metadata: Metadata = { title: "Your account - Yearlong" };
export const dynamic = "force-dynamic";

const lastPaddleSync = new Map<string, number>();

function money(amount: string | null, currency: string | null): string {
  if (!amount || !currency) return "";
  const zeroDecimal = ["JPY", "KRW", "VND", "CLP"].includes(currency);
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(Number(amount) / (zeroDecimal ? 1 : 100));
}

function day(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ paid?: string; reset?: string; portal?: string }> }) {
  const account = await currentAccount();
  if (!account) redirect("/signin");
  const { paid, reset, portal } = await searchParams;
  let reg = await registrationFor(account.id);
  // Not recorded yet but this account has been to checkout: ask Paddle directly, in case the webhook is late or failed.
  // Checked at most every 30 s per account (right after paying, ?paid=1, always), so reloading the page
  // doesn't wait on Paddle's API each time. shortcut: per-instance memory, move to the database if it matters.
  if (!reg && account.paddle_customer_id && (paid || Date.now() - (lastPaddleSync.get(account.id) ?? 0) > 30_000)) {
    lastPaddleSync.set(account.id, Date.now());
    reg = await syncFromPaddle(account).catch((err) => {
      console.error("account: Paddle sync failed", err);
      return null;
    });
  }

  return (
    <AccountShell>
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Signed in as</p>
      <p className="mt-0.5 break-all font-semibold">{account.name ? `${account.name} · ${account.email}` : account.email}</p>
      {reset && <p className="mt-4 rounded-[10px] bg-blue-soft px-3.5 py-3 text-[14px]">Your password is changed. Other devices were signed out.</p>}
      {!account.email_verified_at && <VerifyNotice email={account.email} />}

      <div className="mt-6 border-t border-edge pt-6">
        {reg ? (
          <>
            <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">You&rsquo;re registered for 2027</h1>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
              <dt className="text-muted">Status</dt>
              <dd className="font-semibold capitalize">{reg.scheduled_change === "cancel" ? "Ends at renewal" : (reg.status ?? "active").replace("_", " ")}</dd>
              {reg.amount && (<><dt className="text-muted">Paid</dt><dd className="font-semibold">{money(reg.amount, reg.currency)} on {day(reg.first_paid_at)}</dd></>)}
              {reg.next_billed_at && reg.scheduled_change !== "cancel" && (<><dt className="text-muted">Renews</dt><dd className="font-semibold">{day(reg.next_billed_at)} at the same price</dd></>)}
            </dl>
            {(await hasAccess(account.id)) ? (
              <a href="/" className={`${primaryButtonClass} mt-5 flex justify-center`}>Open Yearlong</a>
            ) : (
              <p className="mt-4 text-[14px] text-warn-ink">This registration is paused, so the app is closed for now. Reply to your receipt email and we&rsquo;ll sort it out.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
              <form action={openBillingPortal}><button type="submit" className="font-semibold text-blue">Manage billing</button></form>
              <a href="/plan" className="font-semibold text-blue">What&rsquo;s included</a>
            </div>
            {portal === "failed" && <p className="mt-3 text-[14px] text-warn-ink">Couldn&rsquo;t open billing just now. Try again in a minute, or reply to your receipt email.</p>}
            <p className="mt-4 text-[14px] text-muted">Paddle emailed your receipt. Your account works on the web at useyearlong.com on any device.</p>
          </>
        ) : paid ? (
          <WaitForPayment />
        ) : (
          <>
            <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Finish registering</h1>
            <p className="mt-1.5 text-muted">
              $20.27 a year, renewing at the same price until you cancel. Register by 12 January and keep $20.27 as your price every year after. You can use Yearlong straight after paying.
            </p>
            <div className="mt-5">
              {checkoutConfigured() ? <PayButton /> : <p className="text-[14px] text-warn-ink">Payments aren&rsquo;t open yet. Check back soon.</p>}
            </div>
          </>
        )}
      </div>

      <form action={signOut} className="mt-6 border-t border-edge pt-4">
        <button type="submit" className="text-[14px] font-semibold text-muted hover:text-ink">Sign out</button>
      </form>
    </AccountShell>
  );
}
