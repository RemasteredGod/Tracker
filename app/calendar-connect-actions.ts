"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { addIcsConnection, connectFeatureOn, removeConnection } from "@/lib/calendar-connections";
import { enterAs } from "@/lib/tenant";

export interface AddLinkState { error?: string; ok?: boolean }

/** Adds a calendar by its iCal / webcal link (Apple iCloud, Proton, Fastmail and others). */
export async function addCalendarLink(_prev: AddLinkState, form: FormData): Promise<AddLinkState> {
  const user = await requireSession();
  enterAs(user);
  if (!connectFeatureOn()) return { error: "Calendar connections are not available yet." };
  const link = form.get("link");
  const label = form.get("label");
  if (typeof link !== "string") return { error: "Paste a calendar link." };
  try {
    await addIcsConnection(user.userId, link, typeof label === "string" ? label : "");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not add that calendar." };
  }
  revalidatePath("/settings");
  revalidatePath("/calendar");
  return { ok: true };
}

/** Removes a connection: stops writing, deletes its stored tokens or link and, for Google, cancels the grant (and, if asked, deletes the Yearlong calendar). */
export async function disconnectCalendar(form: FormData): Promise<void> {
  const user = await requireSession();
  enterAs(user);
  const id = form.get("id");
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return;
  try {
    await removeConnection(user.userId, id, { deleteYearlongCalendar: form.get("deleteYearlong") === "on" });
  } catch (e) {
    console.error("[calendar-connect] disconnect failed:", e instanceof Error ? e.message : "unknown");
  }
  revalidatePath("/settings");
  revalidatePath("/calendar");
}
