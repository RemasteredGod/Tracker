import type { Metadata } from "next";
import { Diamond } from "@/components/diamond";
import { IconLock } from "@/components/icons";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in - Yearlong" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Madder panel: brand and promise. Dark ink on madder in both themes. */}
      <section className="flex flex-col justify-between gap-10 bg-accent px-6 py-8 text-[#1a0905] md:w-[44%] md:px-[5%] md:py-12">
        <div className="flex items-center gap-2.5">
          <Diamond size={26} done color="#1a0905" />
          <span className="text-[22px] font-bold" style={{ fontStretch: "110%" }}>Yearlong</span>
        </div>
        <div className="hidden flex-col gap-5 md:flex">
          <h2 className="max-w-[12ch] text-[56px] leading-[1.05] font-bold tracking-[-0.01em]" style={{ fontStretch: "118%" }}>Your day in one place.</h2>
          <p className="max-w-[34ch] text-[20px] font-medium">Tasks, calendar, habits and goals, on your phone and every screen you use.</p>
        </div>
        <p className="hidden text-[15px] font-semibold md:block">Phone, tablet, desktop and vertical monitor. One account, always in sync.</p>
      </section>

      <main className="relative flex flex-1 items-center justify-center px-6 py-12">
        <div className="flex w-full max-w-[400px] flex-col gap-6">
          <h1 className="text-[34px] font-bold tracking-[-0.01em]" style={{ fontStretch: "112%" }}>Sign in</h1>
          <LoginForm next={next ?? "/"} />
          <p className="flex items-center justify-center gap-1.5 text-[13px] text-dim">
            <IconLock size={12} />
            Private, single-user app
          </p>
        </div>
      </main>
    </div>
  );
}
