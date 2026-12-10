"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions";
import { Diamond } from "@/components/diamond";
import {
  IconCalendar, IconGoals, IconGrowth, IconLogout, IconSettings, IconTasks, IconToday, IconTracker,
} from "@/components/icons";
import { QuickAddButton } from "@/components/quick-add";

type NavItem = { href: string; label: string; Icon: typeof IconToday };

const TODAY: NavItem = { href: "/", label: "Today", Icon: IconToday };
const TASKS: NavItem = { href: "/tasks", label: "Tasks", Icon: IconTasks };
const CALENDAR: NavItem = { href: "/calendar", label: "Calendar", Icon: IconCalendar };
const GOALS: NavItem = { href: "/goals", label: "Goals", Icon: IconGoals };
const HABITS: NavItem = { href: "/tracker", label: "Habits", Icon: IconTracker };
const REVIEW: NavItem = { href: "/growth", label: "Review", Icon: IconGrowth };
const SETTINGS: NavItem = { href: "/settings", label: "Settings", Icon: IconSettings };
const PROGRESS = [GOALS, HABITS, REVIEW];

function useActive() {
  const pathname = usePathname();
  return (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
}

/** Madder rounded square with the diamond cut out in dark ink. */
function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[9px] bg-accent" style={{ width: size, height: size }}>
      <Diamond size={Math.round(size * 0.62)} done color="#1a0905" />
    </span>
  );
}

function Avatar({ name, size = 26 }: { name: string; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full border border-accent font-semibold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

/** Segmented control shared by Goals, Habits and Review: the Progress sections. */
export function ProgressTabs() {
  const isActive = useActive();
  return (
    <div role="tablist" aria-label="Progress" className="flex w-fit max-w-full rounded-[10px] bg-card p-1">
      {PROGRESS.map((n) => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            role="tab"
            aria-selected={active}
            href={n.href}
            className={`flex h-9 min-w-20 items-center justify-center rounded-lg px-4 text-[14px] font-semibold ${active ? "bg-active text-ink" : "text-muted hover:text-ink"}`}
          >
            {n.label}
          </Link>
        );
      })}
    </div>
  );
}

/** Full sidebar (232px): brand, New task, Today, Tasks, Calendar, Progress group, Settings, user. */
export function Sidebar({ name, openTasks }: { name: string; openTasks: number | null }) {
  const isActive = useActive();
  const item = (n: NavItem, sub = false) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={`flex h-10 items-center gap-3 rounded-[10px] px-3 font-semibold ${sub ? "pl-[42px]" : ""} ${active ? "bg-active text-ink" : "text-muted hover:bg-raised hover:text-ink"}`}
      >
        {!sub && <n.Icon size={18} className={active ? "text-accent" : undefined} />}
        {n.label}
        {n.href === "/tasks" && openTasks ? <span className="ml-auto font-mono text-[12px] text-dim">{openTasks}</span> : null}
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-[232px] shrink-0 flex-col gap-0.5 border-r border-rule bg-panel px-3.5 py-5">
      <div className="flex items-center gap-2.5 px-1 pb-4">
        <Logo size={30} />
        <span className="text-[17px] font-bold tracking-[-0.01em]" style={{ fontStretch: "110%" }}>Yearlong</span>
      </div>
      <div className="pb-3"><QuickAddButton variant="side" /></div>
      {item(TODAY)}
      {item(TASKS)}
      {item(CALENDAR)}
      <div className="mt-3 flex h-10 items-center gap-3 px-3 font-semibold text-dim">
        <IconGrowth size={18} /> Progress
      </div>
      {PROGRESS.map((n) => item(n, true))}
      <div className="flex-1" />
      {item(SETTINGS)}
      <div className="mt-2 flex items-center gap-2.5 border-t border-rule pt-3 pr-1.5 pl-2.5">
        <Avatar name={name} size={30} />
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{name}</span>
        <form action={logout}>
          <button aria-label="Log out" className="flex size-8 items-center justify-center rounded-md text-dim hover:bg-raised hover:text-ink">
            <IconLogout size={16} />
          </button>
        </form>
      </div>
    </nav>
  );
}

/** Icon rail (72px) with short labels: tablet portrait and vertical monitor. */
export function IconRail({ name }: { name: string }) {
  const isActive = useActive();
  const item = (n: NavItem) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-label={n.label}
        title={n.label}
        aria-current={active ? "page" : undefined}
        className={`flex h-[52px] w-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${active ? "bg-active text-ink" : "text-muted hover:bg-raised hover:text-ink"}`}
      >
        <n.Icon size={19} className={active ? "text-accent" : undefined} />
        {n.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col items-center gap-1 border-r border-rule bg-panel py-[18px]">
      <div className="pb-2"><Diamond size={30} done color="var(--color-accent)" /></div>
      <div className="pb-2"><QuickAddButton variant="rail" /></div>
      {[TODAY, TASKS, CALENDAR, GOALS, HABITS, REVIEW].map(item)}
      <div className="flex-1" />
      {item(SETTINGS)}
      <form action={logout} className="pt-1">
        <button aria-label="Log out" title="Log out" className="flex size-11 items-center justify-center rounded-[10px] text-dim hover:bg-raised hover:text-ink">
          <Avatar name={name} size={30} />
        </button>
      </form>
    </nav>
  );
}

/** Bottom tab bar for phones: Today, Tasks, capture, Calendar, Progress. */
export function BottomTabs() {
  const isActive = useActive();
  const tab = (n: NavItem, active = isActive(n.href)) => (
    <Link
      key={n.href}
      href={n.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-accent" : "text-dim"}`}
    >
      <n.Icon size={22} />
      {n.label}
    </Link>
  );
  const progress = PROGRESS.some((n) => isActive(n.href));
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-rule bg-panel pt-2">
      {tab(TODAY)}
      {tab(TASKS)}
      <QuickAddButton variant="tab" />
      {tab(CALENDAR)}
      {tab({ ...GOALS, label: "Progress", Icon: IconGrowth }, progress)}
    </nav>
  );
}

export { Avatar };
