import type { Metadata } from "next";
import { A, H2, LegalPage, Mail, P, UL } from "@/components/legal";

export const metadata: Metadata = {
  title: "Contact - Yearlong",
  description: "Contact Yearlong support at ashutosh@useyearlong.com. We reply within 2 business days.",
  alternates: { canonical: "/contact" },
  robots: { index: true, follow: true },
};

export default function ContactPage() {
  return (
    <LegalPage title="Contact" updated={null}>
      <P>Yearlong is run by Ashutosh. For support, billing, refunds, or to export or delete your data, write to <Mail />.</P>
      <P>We reply within <strong>2 business days</strong>.</P>
      <H2>Useful details to include</H2>
      <UL>
        <li>The email you signed up or paid with.</li>
        <li>Your Paddle order number, for billing and refunds.</li>
        <li>What happened, and whether you use the web or the Android app.</li>
      </UL>
      <H2>Policies</H2>
      <UL>
        <li><A href="/pricing">Pricing</A></li>
        <li><A href="/terms">Terms of service</A></li>
        <li><A href="/privacy">Privacy policy</A></li>
        <li><A href="/refunds">Refund policy</A></li>
      </UL>
    </LegalPage>
  );
}
