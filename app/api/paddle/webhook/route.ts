import { NextResponse, type NextRequest } from "next/server";
import { claimEvent, forgetEvent, handleEvent, verifySignature, type PaddleEvent } from "@/lib/paddle";

export const dynamic = "force-dynamic";

/**
 * Paddle notification destination. Paddle treats only a 2xx within 5 seconds
 * as delivered and retries anything else, so every failure returns 500 and a
 * handled or duplicate event returns 200.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET?.trim();
  const signature = req.headers.get("paddle-signature") ?? "";
  const raw = await req.text(); // the exact bytes Paddle signed
  if (!secret) return NextResponse.json({ error: "not configured" }, { status: 500 });
  if (!signature || !raw) return NextResponse.json({ error: "missing signature or body" }, { status: 400 });
  if (!verifySignature(raw, signature, secret)) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  let event: PaddleEvent;
  try {
    event = JSON.parse(raw) as PaddleEvent;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!event?.event_id || !event.event_type || !event.occurred_at) {
    return NextResponse.json({ error: "not an event" }, { status: 400 });
  }

  try {
    if (!(await claimEvent(event))) return NextResponse.json({ ok: true, duplicate: true });
  } catch (err) {
    console.error("paddle webhook: could not record event", event.event_id, err);
    return NextResponse.json({ error: "storage" }, { status: 500 });
  }
  try {
    await handleEvent(event);
  } catch (err) {
    console.error("paddle webhook: handling failed", event.event_id, event.event_type, err);
    await forgetEvent(event.event_id).catch(() => {});
    return NextResponse.json({ error: "handler" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
