import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/auth-form";
import { AccountShell } from "@/components/account/shell";
import { currentAccount } from "@/lib/accounts";
import { hasAccess } from "@/lib/tenant";

export const metadata: Metadata = { title: "Sign in - Yearlong" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safe = typeof next === "string" && /^\/(?![\/\\])[^\s]*$/.test(next) && next.length <= 500 ? next : undefined;
  const account = await currentAccount();
  if (account) redirect((await hasAccess(account.id)) ? safe ?? "/" : "/account");
  return (
    <AccountShell>
      <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Sign in</h1>
      <p className="mt-1.5 mb-6 text-muted">Welcome back to Yearlong.</p>
      <AuthForm mode="signin" next={safe} />
      <p className="mt-4 text-center text-[14px]">
        <a href="/forgot" className="font-semibold text-blue">Forgot password?</a>
      </p>
      <p className="mt-2 text-center text-[14px] text-muted">
        New here? <a href="/signup" className="font-semibold text-blue">Create an account</a>
      </p>
    </AccountShell>
  );
}
