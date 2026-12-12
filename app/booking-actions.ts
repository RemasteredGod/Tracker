"use server";

import { revalidatePath } from "next/cache";
import { queueCalendarPush } from "@/lib/calendar-push";
import { requireOwner } from "@/lib/auth";
import { must } from "@/lib/supabase";
import { enterAs, udb } from "@/lib/tenant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Owner only: cancel a visitor's booking, which frees the slot on the public page. */
export async function cancelBooking(form: FormData): Promise<void> {
  enterAs(await requireOwner());
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Unknown booking.");
  must(await udb().from("bookings").update({ status: "cancelled" }).eq("id", id));
  revalidatePath("/calendar");
  revalidatePath("/today");
  queueCalendarPush();
}
