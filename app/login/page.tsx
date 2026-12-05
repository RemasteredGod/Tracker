import type { Metadata } from "next";
import { IconCheck, IconLock } from "@/components/icons";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Tracker" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;

  return (
    <div className="relative flex min-h-dvh items-center justify-center px-5 py-16 text-sm">
      <div className="flex w-full max-w-[380px] flex-col gap-7">
        <div className="flex flex-col gap-4">
          <div className="flex size-10 items-center justify-center rounded-[11px] bg-accent text-accent-ink">
            <IconCheck size={22} />
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">Sign in to Tracker</h1>
            <p className="text-muted">Your tasks, calendar and goals on every device.</p>
          </div>
        </div>
        <LoginForm next={next ?? "/"} />
      </div>
      <p className="absolute inset-x-0 bottom-8 flex items-center justify-center gap-1.5 text-xs text-dim">
        <IconLock size={12} />
        Private, single-user app
      </p>
    </div>
  );
}
