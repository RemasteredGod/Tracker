import Link from "next/link";
import type { ReactNode } from "react";

export const SUPPORT_EMAIL = "ashutosh@useyearlong.com";

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/plan", label: "Plan" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refunds", label: "Refunds" },
  { href: "/contact", label: "Contact" },
];

/** Links every public page shows: Pricing, Terms, Privacy, Refunds, Contact and the support email. */
export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-edge pt-5 text-center text-[13px] text-dim">
      <nav aria-label="Legal and support" className="flex flex-wrap justify-center gap-x-5 gap-y-1">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="underline-offset-2 hover:underline">{l.label}</Link>
        ))}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline-offset-2 hover:underline">{SUPPORT_EMAIL}</a>
      </nav>
      <p className="mt-2 text-faint">Yearlong · useyearlong.com · Payments by Paddle</p>
    </footer>
  );
}

/** Plain readable page, about 720px wide, for the public pricing and legal routes. */
export function LegalPage({ title, updated = "11 December 2026", children }: { title: string; updated?: string | null; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <div className="mx-auto w-full max-w-[720px] px-5 py-8 sm:py-12">
        <Link href="/" className="text-[14px] font-semibold text-dim underline-offset-2 hover:underline">← Yearlong</Link>
        <main className="legal mt-6 text-[16px] leading-[1.65]">
          <h1 className="m-0 text-[34px] leading-tight font-bold">{title}</h1>
          {updated && <p className="mt-1 text-[14px] text-dim">Last updated: {updated}</p>}
          {children}
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-9 mb-2 text-[21px] leading-snug font-bold">{children}</h2>;
}
export function P({ children }: { children: ReactNode }) {
  return <p className="my-3">{children}</p>;
}
export function UL({ children }: { children: ReactNode }) {
  return <ul className="my-3 list-disc space-y-1.5 pl-6">{children}</ul>;
}
export function A({ href, children }: { href: string; children: ReactNode }) {
  const cls = "font-semibold text-accent-hover underline underline-offset-2";
  return href.startsWith("/") ? <Link href={href} className={cls}>{children}</Link> : <a href={href} className={cls}>{children}</a>;
}
export function Mail() {
  return <A href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</A>;
}
