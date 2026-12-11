"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { beginCheckout } from "@/app/account/actions";
import { primaryButtonClass } from "./shell";

interface PaddleJs {
  Environment: { set(env: string): void };
  Initialize(opts: { token: string }): void;
  Checkout: { open(opts: unknown): void };
}

let paddleLoad: Promise<PaddleJs> | null = null;

function loadPaddle(environment: string, token: string): Promise<PaddleJs> {
  paddleLoad ??= new Promise<PaddleJs>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    s.onload = () => {
      const P = (window as unknown as { Paddle: PaddleJs }).Paddle;
      if (environment === "sandbox") P.Environment.set("sandbox");
      P.Initialize({ token });
      resolve(P);
    };
    s.onerror = () => {
      paddleLoad = null;
      reject(new Error("Paddle didn't load"));
    };
    document.head.appendChild(s);
  });
  return paddleLoad;
}

/** Creates the transaction on the server, then opens Paddle's overlay checkout for it. */
export function PayButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const res = await beginCheckout();
      if (!res.ok) throw new Error(res.error);
      const P = await loadPaddle(res.checkout.environment, res.checkout.clientToken);
      P.Checkout.open({
        transactionId: res.checkout.transactionId,
        settings: { displayMode: "overlay", theme: "light", successUrl: `${window.location.origin}/account?paid=1` },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout couldn't start.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={pay} disabled={busy} className={primaryButtonClass}>
        {busy ? "Opening checkout…" : "Pay $20.27 and register"}
      </button>
      {error && <p role="alert" className="mt-3 text-[14px] text-warn-ink">{error}</p>}
    </>
  );
}

/** After checkout: Paddle confirms the payment by webhook a few seconds later, so re-check for a minute. */
export function WaitForPayment() {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries >= 20) return;
    const t = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [tries, router]);

  return (
    <>
      <h1 className="text-2xl font-black uppercase leading-tight [font-stretch:75%]">Confirming your payment</h1>
      <p className="mt-1.5 text-muted">
        {tries < 20
          ? "Thanks! Paddle is confirming your payment. This usually takes a few seconds."
          : "This is taking longer than usual. Your receipt from Paddle is your proof of payment; refresh this page in a few minutes."}
      </p>
    </>
  );
}
