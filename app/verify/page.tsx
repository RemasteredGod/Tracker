import type { Metadata } from "next";
import { AccountShell } from "@/components/account/shell";
import { consumeToken, currentAccount, markEmailVerified } from "@/lib/accounts";

export const metadata: Metadata = { title: "Confirm your email - Yearlong", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * The link from the confirmation email. Confirming on open is fine here: a
 * mail scanner that opens the link first only confirms the address early.
 */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const accountId = await consumeToken(token, "verify");
  if (accountId) await markEmailVerified(accountId);
  const signedIn = Boolean(await currentAccount());

  return (
    <AccountShell>
      {accountId ? (
        <>
          <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Email confirmed</h1>
          <p className="mt-1.5 text-muted">Thanks. Your Yearlong account is all set.</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">This link has expired</h1>
          <p className="mt-1.5 text-muted">
            Confirmation links work once and for 24 hours. If you already confirmed, you&rsquo;re fine. Otherwise, sign in and send a new one from your account.
          </p>
        </>
      )}
      <a href={signedIn ? "/account" : "/signin"} className="mt-6 inline-block font-semibold text-blue">
        {signedIn ? "Go to your account" : "Sign in"}
      </a>
    </AccountShell>
  );
}
