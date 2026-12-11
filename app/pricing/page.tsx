import type { Metadata } from "next";
import Link from "next/link";
import { A, H2, LegalPage, Mail, P } from "@/components/legal";

export const metadata: Metadata = {
  title: "Pricing - Yearlong",
  description: "Yearlong 2027 costs $20.27 USD for the whole year, billed once. Register by 12 January 2027 to keep that price every year.",
  alternates: { canonical: "/pricing" },
  robots: { index: true, follow: true },
};

const INCLUDED = [
  "Tasks with quick add: type \"tomorrow 5pm #college every Monday\" and it is understood",
  "Today, Upcoming, All and Board views, plus a calendar (agenda, day, week, month)",
  "Goals by number, milestones or linked tasks, with progress and a reflection when done",
  "Habits with streaks and a heatmap, and a weekly review",
  "Android app that works offline and syncs when you are back online",
  "Connect ChatGPT, Claude and other AI apps (MCP with OAuth), only when you approve",
  "A public day page for sharing free time slots",
  "Export all your data as JSON or CSV at any time",
];

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: "Is it a subscription?", a: "No. $20.27 USD is one payment for all of 2027. It does not renew by itself." },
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
        <p className="mt-2 mb-0 text-[44px] leading-none font-black">$20.27 <span className="text-[16px] font-semibold text-dim">USD for all of 2027</span></p>
        <p className="mt-2 text-[14px] text-dim">Billed once. Prices are in US dollars. Taxes are added at checkout where they apply.</p>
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
