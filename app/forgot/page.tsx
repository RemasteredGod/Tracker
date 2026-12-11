import type { Metadata } from "next";
import { AccountShell } from "@/components/account/shell";
import { ForgotForm } from "@/components/account/password-forms";

export const metadata: Metadata = { title: "Forgot password - Yearlong" };

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return (
    <AccountShell>
      <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Forgot your password?</h1>
      {sent ? (
        <p className="mt-3 text-muted">
          If there&rsquo;s a Yearlong account for that email, we&rsquo;ve sent a link to reset the password. It works for 1 hour. Check your spam folder if it doesn&rsquo;t arrive in a few minutes.
        </p>
      ) : (
        <>
          <p className="mt-1.5 mb-6 text-muted">Enter your account&rsquo;s email and we&rsquo;ll send you a link to choose a new password.</p>
          <ForgotForm />
        </>
      )}
      <p className="mt-5 text-center text-[14px] text-muted">
        Remembered it? <a href="/signin" className="font-semibold text-blue">Sign in</a>
      </p>
    </AccountShell>
  );
}
