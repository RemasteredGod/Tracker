import { NextResponse } from "next/server";
import { checkoutConfig } from "@/lib/paddle";

export const dynamic = "force-dynamic";

/** Public: what the landing page needs to open Paddle checkout (client token and price are public by design). */
export function GET() {
  const cfg = checkoutConfig();
  return NextResponse.json(cfg ? { enabled: true, ...cfg } : { enabled: false });
}
