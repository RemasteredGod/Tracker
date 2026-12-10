"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions";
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

/** Yearlong mark: an ink card with a corral-blue header band and two lines. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="4" width="27" height="22" rx="4" fill="var(--color-solid)" />
      <rect x="1.5" y="4" width="27" height="6" rx="3" fill="#1D3FA6" />
      <path d="M7 15.5h16M7 20.5h10" stroke="var(--color-solid-ink)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-accent font-black text-white"
      style={{ width: size, height: size, fontSize: size * 0.44, fontStretch: "70%" }}
    >
      {initials(name)}
    </span>
  );
}

export type YearInfo = { year: number; day: number; total: number };

/** Segmented control shared by Goals, Habits and Review: the Progress sections. */
export function ProgressTabs() {
  const isActive = useActive();
  return (
    <div role="tablist" aria-label="Progress" className="flex w-fit max-w-full rounded-[10px] bg-active p-1">
      {PROGRESS.map((n) => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            role="tab"
            aria-selected={active}
            href={n.href}
            className={`flex h-9 min-w-20 items-center justify-center rounded-lg px-4 text-[14px] font-semibold ${active ? "bg-card font-bold text-ink shadow-[0_1px_2px_rgba(20,20,20,.12)]" : "text-muted hover:text-ink"}`}
          >
            {n.label}
          </Link>
        );
      })}
    </div>
  );
}

/** Full sidebar (232px): brand, New task, Today, Tasks, Calendar, Progress group, year bar, Settings, user. */
export function Sidebar({ name, openTasks, year }: { name: string; openTasks: number | null; year: YearInfo }) {
  const isActive = useActive();
  const item = (n: NavItem) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={`flex h-10 shrink-0 items-center gap-3 rounded-[9px] px-3 ${active ? "bg-active font-bold text-ink" : "font-medium text-ink-2 hover:bg-raised hover:text-ink"}`}
      >
        <n.Icon size={18} strokeWidth={2} />
        <span className="flex-1">{n.label}</span>
        {n.href === "/tasks" && openTasks ? <span className="text-[13px] font-bold text-dim">{openTasks}</span> : null}
      </Link>
    );
  };
  const pct = (year.day / year.total) * 100;

  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-[232px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-edge bg-panel px-3.5 pt-5 pb-4">
      <Link href="/" className="flex items-center gap-2.5 px-2.5 pt-0.5 pb-[18px] text-ink">
        <Logo size={26} />
        <span className="text-[24px] leading-none font-black tracking-[.03em] uppercase" style={{ fontStretch: "62%" }}>Yearlong</span>
      </Link>
      <div className="pb-3.5"><QuickAddButton variant="side" /></div>
      {item(TODAY)}
      {item(TASKS)}
      {item(CALENDAR)}
      <div className="px-3 pt-[18px] pb-1.5 text-[12.5px] font-bold tracking-[.08em] text-dim uppercase">Progress</div>
      {PROGRESS.map((n) => item(n))}
      <div className="mt-auto flex flex-col gap-0.5 pt-4">
        <div className="mx-0.5 mb-3 rounded-[10px] bg-bg px-2.5 py-3" role="img" aria-label={`${year.year}: day ${year.day} of ${year.total}`}>
          <div className="flex items-baseline justify-between text-[13px] text-muted">
            <b className="text-[18px] font-black text-ink" style={{ fontStretch: "70%" }}>{year.year}</b>
            <span>Day {year.day} of {year.total}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-[3px] bg-edge">
            <i className="block h-full rounded-[3px] bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 text-[12.5px] text-dim">{year.total - year.day} days left this year</div>
        </div>
        {item(SETTINGS)}
        <div className="mt-1.5 flex items-center gap-2.5 border-t border-edge pt-2.5 pr-1 pl-3">
          <Avatar name={name} size={32} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-bold">{name}</div>
            <div className="text-[12.5px] text-dim">Owner</div>
          </div>
          <form action={logout}>
            <button aria-label="Log out" title="Log out" className="flex size-8 items-center justify-center rounded-md text-dim hover:bg-raised hover:text-ink">
              <IconLogout size={16} />
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}

/** Icon rail (72px) with short labels and a vertical year bar: tablet portrait and vertical monitor. */
export function IconRail({ name, year }: { name: string; year: YearInfo }) {
  const isActive = useActive();
  const item = (n: NavItem) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        title={n.label}
        aria-current={active ? "page" : undefined}
        className={`flex w-[60px] shrink-0 flex-col items-center gap-1 rounded-xl pt-2 pb-1.5 text-[11.5px] leading-tight ${active ? "bg-active font-bold text-ink" : "font-medium text-ink-2 hover:bg-raised hover:text-ink"}`}
      >
        <n.Icon size={20} strokeWidth={2} />
        {n.label}
      </Link>
    );
  };
  const pct = (year.day / year.total) * 100;
  const settingsActive = isActive(SETTINGS.href);
  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-[72px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-edge bg-panel pt-[18px] pb-4">
      <Link href="/" aria-label="Yearlong" className="mb-3.5"><Logo size={28} /></Link>
      <div className="mb-3.5"><QuickAddButton variant="rail" /></div>
      {[TODAY, TASKS, CALENDAR].map(item)}
      <span aria-hidden="true" className="my-2 h-px w-7 shrink-0 bg-edge" />
      {[GOALS, HABITS, REVIEW].map(item)}
      <div className="mt-auto flex flex-col items-center gap-2 pt-4">
        <div role="img" aria-label={`${year.year}: day ${year.day} of ${year.total}`} className="mb-2.5 flex flex-col items-center gap-1.5 text-[11.5px]">
          <span className="text-[14px] font-black" style={{ fontStretch: "70%" }}>{year.year}</span>
          <span className="relative h-[120px] w-2 overflow-hidden rounded bg-edge">
            <i className="absolute inset-x-0 bottom-0 rounded bg-accent" style={{ height: `${pct}%` }} />
          </span>
          <span className="text-center leading-tight text-muted">{year.day}<br />of {year.total}</span>
        </div>
        <Link
          href={SETTINGS.href}
          aria-label="Settings"
          title="Settings"
          aria-current={settingsActive ? "page" : undefined}
          className={`flex size-11 items-center justify-center rounded-xl ${settingsActive ? "bg-active text-ink" : "text-ink-2 hover:bg-raised"}`}
        >
          <IconSettings size={20} strokeWidth={2} />
        </Link>
        <form action={logout}>
          <button aria-label={`Log out ${name}`} title="Log out" className="flex size-11 items-center justify-center rounded-xl hover:bg-raised">
            <Avatar name={name} size={34} />
          </button>
        </form>
      </div>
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
      className={`flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-ink" : "text-dim"}`}
    >
      <n.Icon size={22} />
      {n.label}
    </Link>
  );
  const progress = PROGRESS.some((n) => isActive(n.href));
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center border-t border-edge bg-panel pt-2">
      {tab(TODAY)}
      {tab(TASKS)}
      <QuickAddButton variant="tab" />
      {tab(CALENDAR)}
      {tab({ ...GOALS, label: "Progress", Icon: IconGrowth }, progress)}
    </nav>
  );
}

export { Avatar };
