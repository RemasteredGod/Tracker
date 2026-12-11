import type { Metadata } from "next";
import Link from "next/link";
import { A, H2, LegalPage, Mail, P } from "@/components/legal";
import { currentAccount } from "@/lib/accounts";
import { registrationFor } from "@/lib/paddle";
import { PLAN_GROUPS, SHIPPED, type FeatureStatus } from "@/lib/plan";
import { hasAccess } from "@/lib/tenant";
import { openBillingPortal } from "@/app/account/actions";

export const metadata: Metadata = {
  title: "Your plan - Yearlong",
  description: "What a Yearlong registration includes: what is live today, what is coming next, and what shipped recently.",
  alternates: { canonical: "/plan" },
  robots: { index: true, follow: true },
};

const day = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";

function Pill({ status, when }: { status: FeatureStatus; when?: string }) {
  return status === "live" ? (
    <span className="shrink-0 rounded-full bg-[#dcefe1] px-2.5 py-0.5 text-[12px] font-bold text-[#1d5b32]">Live</span>
  ) : (
    <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-bold text-warn-ink">{when ? `Coming · ${when}` : "Coming"}</span>
  );
}

/** The customer's own plan, when a customer is signed in. Nothing for visitors. */
async function YourPlan() {
  const account = await currentAccount().catch(() => null);
  if (!account) return null;
  const reg = await registrationFor(account.id).catch(() => null);
  const open = reg ? await hasAccess(account.id) : false;
  return (
    <section aria-labelledby="yours" className="my-6 rounded-xl border border-edge bg-card p-5">
      <h2 id="yours" className="m-0 text-[18px] font-bold">Your plan</h2>
      {reg ? (
        <>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
            <dt className="text-dim">Registered</dt>
            <dd className="m-0 font-semibold">{day(reg.first_paid_at)}</dd>
            {reg.next_billed_at && reg.scheduled_change !== "cancel" ? (
              <><dt className="text-dim">Renews</dt><dd className="m-0 font-semibold">{day(reg.next_billed_at)} at the same price</dd></>
            ) : reg.next_billed_at ? (
              <><dt className="text-dim">Ends</dt><dd className="m-0 font-semibold">{day(reg.next_billed_at)} (renewal cancelled)</dd></>
            ) : null}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {open && (
              <Link href="/" className="inline-flex h-[42px] items-center rounded-[10px] bg-accent px-5 font-bold text-accent-ink hover:bg-accent-hover">Open Yearlong</Link>
            )}
            <form action={openBillingPortal}>
              <button className="inline-flex h-[42px] items-center rounded-[10px] border border-edge-2 bg-card px-5 font-bold text-ink hover:bg-raised">Manage billing</button>
            </form>
          </div>
        </>
      ) : (
        <p className="mt-2 mb-0 text-[15px]">
          You&rsquo;re signed in as {account.email} but not registered yet. <A href="/account">Finish registering</A> to open the app.
        </p>
      )}
    </section>
  );
}

export default async function PlanPage() {
  return (
    <LegalPage title="Your plan for 2027" updated={null}>
      <P>
        One registration, $20.27 a year. Everything marked Live works today, on the web, the moment you register. The rest is
        on its way, and this page changes as each part opens.
      </P>
      <YourPlan />

      {PLAN_GROUPS.map((g) => (
        <section key={g.name} aria-labelledby={`g-${g.name}`}>
          <h2 id={`g-${g.name}`} className="mt-9 mb-3 text-[21px] leading-snug font-bold">{g.name}</h2>
          <ul className="m-0 list-none divide-y divide-edge rounded-xl border border-edge bg-card p-0">
            {g.features.map((f) => (
              <li key={f.title} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="m-0 font-semibold">{f.title}</p>
                  <p className="m-0 text-[14px] leading-snug text-dim">{f.detail}</p>
                </div>
                <Pill status={f.status} when={f.when} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <H2>Recently shipped</H2>
      <ul className="m-0 list-none p-0">
        {SHIPPED.map((s) => (
          <li key={s.title} className="flex gap-4 border-t border-edge py-2.5 text-[15px]">
            <span className="w-[120px] shrink-0 text-dim">{day(s.date)}</span>
            <span>{s.title}</span>
          </li>
        ))}
      </ul>

      <H2>Price and renewal</H2>
      <P>
        $20.27 USD a year, renewing each year at the same price until you cancel. Register by 12 January 2027 and $20.27 stays
        your price every year after (Founding runners). Cancel any time from <A href="/account">your account</A>; you keep
        access until the end of the year you paid for. Full refund within 14 days, see the <A href="/refunds">refund policy</A>.
      </P>

      <H2>Ask for something</H2>
      <P>
        Reply to any Yearlong email or write to <Mail />. Requests shape what gets built next.
      </P>
    </LegalPage>
  );
}
