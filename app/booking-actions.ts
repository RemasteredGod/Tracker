"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { db, must } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Owner only: cancel a visitor's booking, which frees the slot on the public page. */
export async function cancelBooking(form: FormData): Promise<void> {
  await requireSession();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Unknown booking.");
  must(await db().from("bookings").update({ status: "cancelled" }).eq("id", id));
  revalidatePath("/calendar");
  revalidatePath("/today");
}
