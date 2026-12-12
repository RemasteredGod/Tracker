"use server";

import { revalidatePath } from "next/cache";
import { queueCalendarPush } from "@/lib/calendar-push";
import {
  bookingHours, bookingLockedFor, currentClient, DAYS_AHEAD, freeSlots, hhmm, LIMITS, newCaptcha, nowInApp,
  recordCaptchaFailure, SLOT_MIN, verifyCaptcha, type CaptchaConfig,
} from "@/lib/booking";
import { addDays, formatShortDate } from "@/lib/dates";
import { busyIntervals } from "@/lib/public-today";
import { sendToAll } from "@/lib/push";
import { OWNER_ID, ownerCtx, ownerDb, runAs } from "@/lib/tenant";

/*
 * Public (signed-out) server action: book a slot on the owner's calendar.
 * No session is required, so every input is re-validated here and the
 * captcha, IP limits and slot availability are all checked server-side.
 */

export interface BookState {
  status: "idle" | "error" | "booked";
  message: string | null;
  /** A fresh built-in captcha after a failed attempt. */
  captcha?: CaptchaConfig;
  /** Echoed back so the form keeps what the visitor typed. */
  values?: { name: string; email: string; note: string };
}

const EMAIL = /^[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]{2,}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function clean(v: FormDataEntryValue | null, max: number): string {
  // Strip control characters; keep it to a single trimmed string.
  return String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

export async function bookSlot(_prev: BookState, form: FormData): Promise<BookState> {
  const values = {
    name: clean(form.get("name"), 80),
    email: clean(form.get("email"), 120),
    note: String(form.get("note") ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, 500),
  };
  const fail = (message: string, freshCaptcha = false): BookState => ({
    status: "error",
    message,
    values,
    ...(freshCaptcha ? { captcha: newCaptcha() } : {}),
  });

  const hours = bookingHours();
  if (!hours) return fail("Booking is switched off.");

  // Honeypot: real visitors never see or fill this field.
  if (String(form.get("website") ?? "") !== "") return fail("Couldn't book that slot.", true);

  const client = await currentClient();
  const locked = await bookingLockedFor(client);
  if (locked) return fail(`Too many failed attempts from this network. Try again in ${Math.ceil(locked / 60)} minutes.`);

  // ── Input ──
  const date = String(form.get("date") ?? "");
  const start = Number(form.get("start"));
  const { today, nowMin } = nowInApp();
  if (!ISO.test(date) || date < today || date > addDays(today, DAYS_AHEAD)) return fail("Pick a day within the next two weeks.");
  if (!Number.isInteger(start) || start % SLOT_MIN !== 0 || start < hours.start || start + SLOT_MIN > hours.end) {
    return fail("Pick one of the free slots.");
  }
  if (values.name.length < 2) return fail("Please enter your name.");
  if (!EMAIL.test(values.email)) return fail("Please enter a valid email address.");

  // ── Captcha ──
  const captcha = await verifyCaptcha(form, client);
  if (!captcha.ok) {
    await recordCaptchaFailure(client);
    return fail(captcha.reason, true);
  }

  // ── IP and global limits ──
  const sb = ownerDb();
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const [perIp, upcoming, global] = await Promise.all([
    sb.from("bookings").select("id", { count: "exact", head: true }).eq("ip_hash", client.ipHash).gte("created_at", since),
    sb.from("bookings").select("id", { count: "exact", head: true }).eq("ip_hash", client.ipHash).eq("status", "booked").gte("date", today),
    sb.from("bookings").select("id", { count: "exact", head: true }).gte("created_at", since),
  ]);
  if (perIp.error || upcoming.error || global.error) return fail("Booking isn't available right now.", true);
  if ((upcoming.count ?? 0) >= LIMITS.perIpUpcoming) return fail("You already have an upcoming booking.", true);
  if ((perIp.count ?? 0) >= LIMITS.perIpPerDay) return fail("Too many bookings from this network today. Please try again tomorrow.", true);
  if ((global.count ?? 0) >= LIMITS.globalPerDay) return fail("Booking is busy right now. Please try again later.", true);

  // ── Slot still free? ──
  const { intervals, bookingsOk } = await busyIntervals(date);
  if (!bookingsOk) return fail("Booking isn't available right now.", true);
  if (!freeSlots(date, today, nowMin, intervals).includes(start)) return fail("Sorry, that slot was just taken. Please pick another.", true);

  const { error } = await sb.from("bookings").insert({
    date,
    start_min: start,
    end_min: start + SLOT_MIN,
    name: values.name,
    email: values.email,
    note: values.note || null,
    ip: client.ip,
    ip_hash: client.ipHash,
    user_agent: client.userAgent || null,
    captcha_ref: captcha.ref,
  });
  if (error) {
    // 23505: unique violation — slot taken in a race, or captcha token replayed.
    return fail(error.code === "23505" ? "Sorry, that slot was just taken. Please pick another." : "Couldn't book that slot.", true);
  }
  queueCalendarPush(OWNER_ID); // the owner's Google "Yearlong" calendar

  try {
    await runAs(ownerCtx(), () => sendToAll({
      title: `New booking · ${formatShortDate(date)} ${hhmm(start)}`,
      body: `${values.name} (${values.email})${values.note ? ` — ${values.note.slice(0, 120)}` : ""}`,
      url: `/calendar?view=day&date=${date}`,
      tag: `booking-${date}-${start}`,
    }));
  } catch {}

  revalidatePath("/today");
  return { status: "booked", message: `You're booked for ${formatShortDate(date)} at ${hhmm(start)}.` };
}
