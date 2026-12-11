import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/auth-form";
import { AccountShell } from "@/components/account/shell";
import { currentAccount } from "@/lib/accounts";

export const metadata: Metadata = { title: "Create your account - Yearlong" };

export default async function SignUpPage() {
  if (await currentAccount()) redirect("/account");
  return (
    <AccountShell>
      <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Register for 2027</h1>
      <p className="mt-1.5 mb-6 text-muted">Create your account, then pay $20.27 for the whole year.</p>
      <AuthForm mode="signup" />
      <p className="mt-5 text-center text-[14px] text-muted">
        Already have an account? <a href="/signin" className="font-semibold text-blue">Sign in</a>
      </p>
    </AccountShell>
  );
}
