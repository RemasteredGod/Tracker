import type { Metadata } from "next";
import Link from "next/link";
import { A, H2, LegalPage, Mail, P } from "@/components/legal";
import { liveFeatures } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Pricing - Yearlong",
  description: "Yearlong costs $20.27 USD a year. Register by 12 January 2027 to keep that price every year.",
  alternates: { canonical: "/pricing" },
  robots: { index: true, follow: true },
};

// One list with /plan, so pricing never promises what isn't live yet.
const INCLUDED = liveFeatures().map((f) => `${f.title}: ${f.detail}`);

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: "Is it a subscription?", a: <>Yes, a yearly one. You pay $20.27 USD when you register and it renews each year on that date at the same price. Cancel any time from your account and you keep access until the end of the year you paid for. See <A href="/plan">what is live and what is coming</A>.</> },
  { q: "What is the early-bird price?", a: "Register by 12 January 2027 and you keep $20.27 every year after (Founding runners). After that date the price may change." },
  { q: "Who takes the payment?", a: "Paddle.com, our merchant of record. Paddle handles billing, tax and invoices. Prices are in US dollars." },
  { q: "Can I get my money back?", a: <>Yes, within 14 days of purchase, no questions asked. See the <A href="/refunds">refund policy</A>.</> },
  { q: "Where do I get help?", a: <>Write to <Mail />. We reply within 2 business days.</> },
];

export default function PricingPage() {
  return (
    <LegalPage title="Pricing" updated={null}>
      <P>One plan. One price. Run the whole year.</P>

      <section aria-labelledby="plan" className="my-6 rounded-xl border border-edge bg-card p-6">
        <h2 id="plan" className="m-0 text-[22px] font-bold">Yearlong 2027</h2>
        <p className="mt-2 mb-0 text-[44px] leading-none font-black">$20.27 <span className="text-[16px] font-semibold text-dim">USD a year</span></p>
        <p className="mt-2 text-[14px] text-dim">Renews yearly at the same price; cancel any time. Prices are in US dollars. Taxes are added at checkout where they apply.</p>
        <p className="mt-4 rounded-lg bg-accent-soft px-3.5 py-2.5 text-[14px] text-warn-ink">
          <strong>Early-bird:</strong> register by <strong>12 January 2027</strong> and keep $20.27 every year after (Founding runners).
        </p>
        <Link href="/signup" className="mt-5 inline-flex h-[46px] items-center justify-center rounded-[10px] bg-accent px-6 font-bold text-accent-ink hover:bg-accent-hover">
          Register
        </Link>
        <p className="mt-3 mb-0 text-[13px] text-dim">Payments by Paddle. 14-day refund.</p>
      </section>

      <H2>What is included</H2>
      <ul className="my-3 list-disc space-y-1.5 pl-6">
        {INCLUDED.map((i) => <li key={i}>{i}</li>)}
      </ul>

      <P>More is on its way, including email reminders and the Android app: see <A href="/plan">the plan</A>.</P>
      <H2>Questions</H2>
      <dl className="m-0">
        {FAQ.map((f) => (
          <div key={f.q} className="mt-4">
            <dt className="font-bold">{f.q}</dt>
            <dd className="m-0 mt-1">{f.a}</dd>
          </div>
        ))}
      </dl>
      <P>Read the <A href="/terms">Terms</A> and the <A href="/privacy">Privacy policy</A> before you buy.</P>
    </LegalPage>
  );
}
