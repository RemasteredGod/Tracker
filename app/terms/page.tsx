import type { Metadata } from "next";
import { A, H2, LegalPage, Mail, P, UL } from "@/components/legal";

export const metadata: Metadata = {
  title: "Terms of service - Yearlong",
  description: "The terms for using Yearlong, a habit, goal and task tracker. Payments are handled by Paddle as merchant of record.",
  alternates: { canonical: "/terms" },
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="12 December 2026">
      <P>
        These terms are between you and Yearlong, operated by Ashutosh, an individual (country and address: [TO CONFIRM]) (&quot;we&quot;, &quot;us&quot;).
        By creating an account or using Yearlong you agree to them. If you do not agree, do not use it.
      </P>

      <H2>1. The service</H2>
      <P>Yearlong is a habit, goal and task tracker for the whole of 2027, on the web at useyearlong.com and as an Android app.</P>

      <H2>2. Your account</H2>
      <UL>
        <li>You must be 13 or older (16 or older in the European Economic Area).</li>
        <li>Give correct details and keep your sign-in details private. You are responsible for what happens under your account.</li>
        <li>Tell us at <Mail /> if you think someone else has used your account.</li>
      </UL>

      <H2>3. Licence</H2>
      <P>
        We give you a personal, non-exclusive, non-transferable licence to use Yearlong for your own use while your access is active.
        You keep all rights to the content you add (your tasks, goals, habits and logs). You give us only the right to store and show it to you so the service works.
      </P>

      <H2>4. Acceptable use</H2>
      <P>Do not:</P>
      <UL>
        <li>break the law or use Yearlong to harm others;</li>
        <li>try to get into accounts or systems that are not yours, or probe, overload or disrupt the service;</li>
        <li>copy, resell or reverse engineer the service, except where the law allows it;</li>
        <li>abuse the public day page or booking form, for example by sending spam.</li>
      </UL>

      <H2>5. AI connections</H2>
      <P>
        You can connect AI apps such as ChatGPT or Claude to your account through MCP with OAuth. A connection is made only when you approve it on the consent screen.
        An approved app can read your habits, goals and tasks and, if you allow write access, log habits, add tasks and create or edit goals.
        You can revoke a connection at any time in Settings. We do not control those AI apps. What they do with data they receive is covered by their own terms and privacy policies.
        You are responsible for what you ask an AI app to do in your account.
      </P>
      <P>
        You can also connect your own calendars (Google, Microsoft or a calendar link). Yearlong reads them to show your events and never changes them; with Google it writes only to a separate &quot;Yearlong&quot; calendar it creates for you.
        You can disconnect at any time in Settings. How we handle that data is set out in the <A href="/privacy">Privacy policy</A>.
      </P>

      <H2>6. Payment, Paddle and price</H2>
      <UL>
        <li>Yearlong costs <strong>$20.27 USD a year</strong>. It is a yearly subscription: it renews automatically each year, on the date you registered, at the same price, until you cancel. You can use the app as soon as you register.</li>
        <li>If you register by 12 January 2027 you keep the price of $20.27 each year after (Founding runners).</li>
        <li>Our order process is run by <strong>Paddle.com</strong>. Paddle.com is the merchant of record for all our orders. Paddle handles payments, billing, tax, invoices and refunds. Paddle&apos;s buyer terms apply to your purchase.</li>
        <li>Prices are in US dollars. Tax is added where it applies.</li>
      </UL>

      <H2>7. Cancellation and refunds</H2>
      <P>
        You can cancel at any time from your account page (Manage billing). Cancelling stops the next renewal; you keep access until the end of the year you have paid for.
        You can have a full refund within 14 days of purchase. See the <A href="/refunds">refund policy</A>. After 14 days there are no refunds, except where the law requires one.
      </P>

      <H2>8. Your data and export</H2>
      <P>
        You own your data. You can export it as JSON or CSV in Settings at any time. To delete your account and data, email <Mail />.
        How we handle personal data is described in the <A href="/privacy">Privacy policy</A>.
      </P>

      <H2>9. Termination</H2>
      <P>
        You can stop at any time. We can suspend or close an account that breaks these terms or harms the service or other people. If we close your account without a breach by you, we will refund the unused part of your payment through Paddle.
        When an account is closed we delete its data as described in the Privacy policy.
      </P>

      <H2>10. Disclaimers</H2>
      <P>
        Yearlong is provided &quot;as is&quot; and &quot;as available&quot;. We do not promise that it will be error-free, always available, or that data cannot be lost.
        Keep your own copy by using export. Nothing here removes rights you have by law.
      </P>

      <H2>11. Limit of liability</H2>
      <P>
        To the most the law allows, we are not liable for indirect or consequential loss, lost profit or lost data, and our total liability for any claim is limited to the amount you paid for Yearlong in the 12 months before the claim.
        Nothing limits liability that cannot be limited by law.
      </P>

      <H2>12. Changes</H2>
      <P>
        We may update these terms. We will change the date at the top and, for material changes, tell you by email or in the app. If you keep using Yearlong after a change, you accept it.
        Changes do not alter a purchase you have already made.
      </P>

      <H2>13. Governing law</H2>
      <P>These terms are governed by the law of [TO CONFIRM]. Courts in [TO CONFIRM] decide disputes, except where consumer law gives you the right to go to your local courts.</P>

      <H2>14. Contact</H2>
      <P>Questions about these terms: <Mail />.</P>
    </LegalPage>
  );
}
