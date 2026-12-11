/**
 * What a Yearlong registration includes, and the state of each part.
 *
 * The one list behind /plan and the "What is included" list on /pricing, so a
 * promise can't drift from what is actually live. Change a status here when a
 * feature ships, and add a line to SHIPPED.
 */

export type FeatureStatus = "live" | "coming";

export interface Feature {
  title: string;
  detail: string;
  status: FeatureStatus;
  /** For coming features: a rough when, never a promise of a day. */
  when?: string;
}

export interface FeatureGroup {
  name: string;
  features: Feature[];
}

export const PLAN_GROUPS: FeatureGroup[] = [
  {
    name: "Track",
    features: [
      { title: "Tasks with quick add", detail: "Type \"tomorrow 5pm #college every Monday\" and it is understood: dates, times, tags, priority and repeats.", status: "live" },
      { title: "Today, Upcoming, All and Board views", detail: "Plus a calendar with agenda, day, week and month.", status: "live" },
      { title: "Goals", detail: "By number, by milestones or by linked tasks, with progress and a reflection when you finish.", status: "live" },
      { title: "Habits with streaks", detail: "Daily, set weekdays or N times a week, with a heatmap of the year.", status: "live" },
      { title: "Journal, numbers and a weekly review", detail: "What went well, mood, sleep or weight, and a look back at each week.", status: "live" },
    ],
  },
  {
    name: "Nudge",
    features: [
      { title: "Push reminders", detail: "A reminder before a task is due and a morning summary, on your phone or computer.", status: "live" },
      { title: "Quitter's Day check-in", detail: "An email on 8 January built from your own streaks, the week most people give up.", status: "coming", when: "8 Jan 2027" },
      { title: "Email reminders", detail: "The morning summary and open habits in your inbox, for days you don't open the app.", status: "coming", when: "Early 2027" },
    ],
  },
  {
    name: "Connect",
    features: [
      { title: "Your AI assistant, connected", detail: "Claude, ChatGPT and other MCP apps can read and update your year, only after you press Allow, and only your own data. Disconnect any time.", status: "live" },
    ],
  },
  {
    name: "Take it with you",
    features: [
      { title: "Every device", detail: "Works in any browser and installs to your home screen or taskbar.", status: "live" },
      { title: "Export everything", detail: "All your data as JSON or CSV, any time.", status: "live" },
      { title: "Android app", detail: "A native app that works offline and syncs when you are back online.", status: "coming", when: "Later in 2027" },
      { title: "Public day page", detail: "Share your free time slots so people can book them.", status: "coming", when: "Later in 2027" },
      { title: "Google Calendar", detail: "Your events next to your tasks and habits.", status: "coming", when: "Later in 2027" },
    ],
  },
];

/** Recently shipped, newest first. */
export const SHIPPED: { date: string; title: string }[] = [
  { date: "2026-12-11", title: "Your own private Yearlong: every account gets its own tracker and AI connection, open as soon as you register" },
  { date: "2026-12-11", title: "A personal \"you're registered\" email after payment" },
  { date: "2026-12-11", title: "Accounts with email confirmation and password reset" },
  { date: "2026-12-11", title: "Registration and payments by Paddle" },
  { date: "2026-12-09", title: "The Yearlong redesign: Today, Tasks, Calendar, Habits, Goals and Review" },
];

export const liveFeatures = (): Feature[] => PLAN_GROUPS.flatMap((g) => g.features.filter((f) => f.status === "live"));
