import "server-only";
import { appTimeZone, formatLongDate, formatTimeOfDay, parseTime, zoned } from "./dates";
import { db, must } from "./supabase";
import type { Priority } from "./types";

/*
 * Data for the public landing page that signed-out visitors see at "/".
 * It deliberately reads only what is shown: title, time, priority and
 * done/not done for today's top-level tasks, plus a count of overdue ones.
 * Notes, tags, goals, subtasks, habits and calendar events are never loaded.
 */

export interface PublicTask {
  id: string;
  title: string;
  time: string | null;
  priority: Priority;
  done: boolean;
}

export interface PublicToday {
  dateLabel: string;
  name: string | null;
  tasks: PublicTask[];
  done: number;
  pending: number;
  overdue: number;
}

const RANK = { high: 0, med: 1, low: 2 } as const;

export async function loadPublicToday(): Promise<PublicToday> {
  const today = zoned(new Date(), appTimeZone()).iso;
  const sb = db();

  const [rows, overdue] = await Promise.all([
    sb.from("tasks").select("id,title,due_time,priority,status")
      .is("parent_id", null).eq("due_date", today)
      .then(must<{ id: string; title: string; due_time: string | null; priority: Priority; status: string }[]>),
    sb.from("tasks").select("id", { count: "exact", head: true })
      .is("parent_id", null).neq("status", "done").lt("due_date", today),
  ]);

  const tasks = rows
    .map((t) => ({ t, min: parseTime(t.due_time) }))
    .sort((a, b) => {
      const ad = a.t.status === "done", bd = b.t.status === "done";
      if (ad !== bd) return ad ? 1 : -1;
      if (a.min !== b.min) return a.min === null ? 1 : b.min === null ? -1 : a.min - b.min;
      return RANK[a.t.priority] - RANK[b.t.priority];
    })
    .map(({ t, min }) => ({
      id: t.id,
      title: t.title,
      time: min !== null ? formatTimeOfDay(t.due_time!) : null,
      priority: t.priority,
      done: t.status === "done",
    }));

  const done = tasks.filter((t) => t.done).length;
  return {
    dateLabel: formatLongDate(today),
    // Only the display name; never fall back to APP_USER_ID (the login ID).
    name: process.env.APP_DISPLAY_NAME?.trim() || null,
    tasks,
    done,
    pending: tasks.length - done,
    overdue: overdue.count ?? 0,
  };
}
