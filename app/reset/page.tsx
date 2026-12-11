import type { Metadata } from "next";
import { AccountShell } from "@/components/account/shell";
import { ResetForm } from "@/components/account/password-forms";
import { tokenValid } from "@/lib/accounts";

export const metadata: Metadata = { title: "Choose a new password - Yearlong", robots: { index: false } };
export const dynamic = "force-dynamic";

/** The link from the reset email. Only checks the token: it is used up when the form is sent, not on open. */
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const ok = await tokenValid(token, "reset");
  return (
    <AccountShell>
      {ok ? (
        <>
          <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Choose a new password</h1>
          <p className="mt-1.5 mb-6 text-muted">This signs you out everywhere else.</p>
          <ResetForm token={token} />
        </>
      ) : (
        <>
          <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">This link has expired</h1>
          <p className="mt-1.5 text-muted">Reset links work once and for 1 hour.</p>
          <a href="/forgot" className="mt-6 inline-block font-semibold text-blue">Send a new link</a>
        </>
      )}
    </AccountShell>
  );
}
