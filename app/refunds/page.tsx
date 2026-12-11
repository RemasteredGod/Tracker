import type { Metadata } from "next";
import { A, H2, LegalPage, Mail, P, UL } from "@/components/legal";

export const metadata: Metadata = {
  title: "Refund policy - Yearlong",
  description: "Yearlong refunds: full refund within 14 days of purchase, no questions asked. Refunds are paid by Paddle.",
  alternates: { canonical: "/refunds" },
  robots: { index: true, follow: true },
};

export default function RefundsPage() {
  return (
    <LegalPage title="Refund policy">
      <P>If Yearlong is not for you, you can have your money back within 14 days of buying it. You do not need to give a reason.</P>

      <H2>14-day refund</H2>
      <P>You can ask for a full refund within <strong>14 days of the purchase date</strong>. We will approve it.</P>

      <H2>How to ask</H2>
      <UL>
        <li>Email <Mail /> from the address you used to buy.</li>
        <li>Include your order number. It is in the receipt Paddle emailed you.</li>
      </UL>
      <P>We reply within 2 business days.</P>

      <H2>How you get the money</H2>
      <P>
        Payments are handled by Paddle.com, our reseller and merchant of record. Paddle pays the refund to your original payment method,
        usually within 5 to 10 business days. Your bank may take longer to show it.
      </P>

      <H2>After 14 days</H2>
      <P>After 14 days there are no refunds, except where the law requires one. Your rights under the law of your country are not affected.</P>

      <H2>Your data</H2>
      <P>When a refund is paid your account is closed. You can export your data first from Settings. See the <A href="/terms">Terms</A> and the <A href="/privacy">Privacy policy</A>.</P>

      <H2>Contact</H2>
      <P><Mail /></P>
    </LegalPage>
  );
}
