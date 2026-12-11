import type { Metadata } from "next";
import { A, H2, LegalPage, Mail, P, UL } from "@/components/legal";

export const metadata: Metadata = {
  title: "Privacy policy - Yearlong",
  description: "What Yearlong collects, why, who processes it, and your rights to access, export, correct and delete your data.",
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <P>
        Yearlong is operated by Ashutosh, an individual (country and address: [TO CONFIRM]). He is the controller of your personal data.
        Contact: <Mail />. We do not sell personal data and we show no ads.
      </P>

      <H2>What we collect and why</H2>
      <UL>
        <li><strong>Account and sign-in:</strong> your sign-in ID and password (checked by the server, never shown) and your session. Needed to run your account.</li>
        <li><strong>Your content:</strong> tasks, goals, habits, habit logs, journal and review notes you write. Needed to give you the service.</li>
        <li><strong>Payment details:</strong> collected and held by Paddle, not by us. We receive the order number, the email, the country and the payment status.</li>
        <li><strong>Technical data:</strong> IP address and request logs for security and to prevent misuse. The public booking form records the IP address of the person booking.</li>
        <li><strong>Phone copy:</strong> the Android app keeps an offline copy of your data on your phone.</li>
        <li><strong>Support email:</strong> what you send us, so we can reply.</li>
      </UL>

      <H2>Legal basis (EEA and UK)</H2>
      <UL>
        <li><strong>Contract:</strong> to provide the service you bought.</li>
        <li><strong>Legitimate interests:</strong> security, preventing abuse and keeping the service working.</li>
        <li><strong>Legal obligation:</strong> tax and accounting records, mostly held by Paddle.</li>
        <li><strong>Consent:</strong> for optional steps such as connecting an AI app. You can withdraw it at any time.</li>
      </UL>

      <H2>Who processes your data</H2>
      <UL>
        <li><strong>Supabase:</strong> stores your tasks, goals, habits and logs in its database.</li>
        <li><strong>Vercel:</strong> hosts the website and the server code.</li>
        <li><strong>Paddle.com:</strong> merchant of record. It processes your payment, tax and invoices under its own privacy policy.</li>
      </UL>
      <P>Google Calendar can be connected read-only. This feature is currently switched off. If it is switched on and you connect it, Google also processes calendar data under its own policy.</P>

      <H2>AI apps</H2>
      <P>
        An AI app such as ChatGPT or Claude can reach your data only after you approve it on the consent screen. It sees only what the access you approved allows (read, or read and write).
        Once data has been sent to an AI app, that provider&apos;s own privacy policy applies to it. To revoke a connection, open Settings, then AI connections, and disconnect the app. The app loses access at once.
      </P>

      <H2>Cookies</H2>
      <P>
        We use one login cookie to keep you signed in (30 days if you pick &quot;Remember me&quot;, 12 hours if not), and small preference cookies for theme, layout and date format.
        We do not use advertising or cross-site tracking cookies.
      </P>

      <H2>How long we keep data</H2>
      <UL>
        <li>Your content stays while your account is open.</li>
        <li>When you ask us to delete your account we remove your data within 30 days. Backups are overwritten on their normal cycle.</li>
        <li>Security logs are kept for a short time, not more than 90 days.</li>
        <li>Paddle keeps order and tax records for as long as the law requires.</li>
      </UL>

      <H2>Security</H2>
      <P>
        Connections use HTTPS. Sign-in attempts are rate-limited. Access to the database is limited to the server. The phone copy is on your device, so use a screen lock.
        No system is perfectly secure. If a breach affects you, we will tell you as the law requires.
      </P>

      <H2>Your rights</H2>
      <P>
        You can ask to <strong>access</strong>, <strong>export</strong>, <strong>correct</strong> or <strong>delete</strong> your data. You can export it yourself in Settings (JSON or CSV). For anything else, or to delete your account, email <Mail />. We reply within 30 days.
      </P>
      <UL>
        <li><strong>GDPR (EEA and UK):</strong> access, rectification, erasure, restriction, portability, objection, and the right to complain to your data protection authority.</li>
        <li><strong>CCPA/CPRA (California):</strong> to know, delete, correct and not be discriminated against. We do not sell or share personal data for advertising.</li>
        <li><strong>DPDP Act 2023 (India):</strong> access, correction, erasure and grievance redressal. Grievance contact: <Mail />.</li>
      </UL>

      <H2>Children</H2>
      <P>Yearlong is not for children under 13 (under 16 in the EEA). We do not knowingly collect their data. If you think a child has given us data, email us and we will delete it.</P>

      <H2>International transfers</H2>
      <P>Our processors may handle data outside your country. Where the law requires it, transfers rely on safeguards such as standard contractual clauses. Server regions: [TO CONFIRM].</P>

      <H2>Changes</H2>
      <P>We may update this policy. We will change the date above and tell you of material changes by email or in the app.</P>

      <H2>Contact</H2>
      <P><Mail />. See also the <A href="/terms">Terms</A> and the <A href="/refunds">refund policy</A>.</P>
    </LegalPage>
  );
}
