import type { Metadata } from "next";
import { IconLock } from "@/components/icons";
import { SiteFooter } from "@/components/legal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in - Yearlong" };

/** The Yearlong mark drawn white-on-red for the track-red brand panel. */
function PanelLogo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="4" width="27" height="22" rx="4" fill="#fff" />
      <rect x="1.5" y="4" width="27" height="6" rx="3" fill="#1D3FA6" />
      <path d="M7 15.5h16M7 20.5h10" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

/** Concentric track lanes, bottom right of the brand panel. */
function Lanes() {
  return (
    <svg viewBox="0 0 720 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="absolute inset-0 -z-10 size-full">
      <g fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="4">
        {[380, 470, 560, 650, 740, 830, 920].map((r) => (
          <circle key={r} cx="860" cy="1060" r={r} />
        ))}
      </g>
    </svg>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;

  return (
    <div className="flex min-h-dvh flex-col bg-bg md:flex-row">
      {/* Track-red panel: brand and promise. White on red in both themes. */}
      <section className="relative isolate flex flex-col justify-between gap-10 overflow-hidden bg-accent px-6 py-7 text-white md:flex-1 md:px-12 md:py-10">
        <Lanes />
        <div className="flex items-center gap-2.5">
          <PanelLogo />
          <span className="text-[28px] leading-none font-black tracking-[.03em] uppercase" style={{ fontStretch: "62%" }}>
            Yearlong
          </span>
        </div>
        <p
          className="hidden max-w-[13ch] text-[64px] leading-[.95] font-black tracking-[-0.01em] md:block"
          style={{ fontStretch: "66%" }}
        >
          Your day in one place.
        </p>
        <p className="hidden max-w-[34ch] text-[18px] text-white/85 md:block">Tasks, calendar, habits and goals, for the whole year.</p>
      </section>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="flex w-full max-w-[380px] flex-col gap-4">
          <h1 className="mb-1 text-[40px] leading-none font-black" style={{ fontStretch: "70%" }}>
            Sign in
          </h1>
          <LoginForm next={next ?? "/"} />
          <p className="mt-2 flex items-center justify-center gap-2 text-[13.5px] text-dim">
            <IconLock size={15} />
            Private, single-user app
          </p>
          <SiteFooter />
        </div>
      </main>
    </div>
  );
}
