import type { Metadata } from "next";

export const metadata: Metadata = { title: "You're registered - Yearlong" };

/**
 * Where Paddle sends buyers after checkout. Thanks only: the registration
 * itself is recorded from Paddle's webhook (/api/paddle/webhook), never here.
 */
export default function WelcomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-6 py-12">
      <div className="w-full max-w-md rounded-2xl bg-card p-8 shadow-sm ring-1 ring-edge">
        <p className="text-xs font-bold tracking-[0.08em] text-accent uppercase">Yearlong · 2027</p>
        <h1 className="mt-2 text-3xl font-black leading-tight uppercase [font-stretch:70%]">You&rsquo;re registered</h1>
        <p className="mt-3 text-muted">
          Thanks for joining. Paddle has emailed your receipt. You keep the $20.27 early-bird price every year you stay.
        </p>
        <p className="mt-3 text-muted">We&rsquo;ll email you when your account is ready to use.</p>
        <a href="/" className="mt-6 inline-block rounded-lg bg-solid px-4 py-2.5 font-semibold text-solid-ink">
          Back to Yearlong
        </a>
      </div>
    </main>
  );
}
