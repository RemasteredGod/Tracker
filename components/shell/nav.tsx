"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions";
import {
  IconCalendar, IconCheck, IconClose, IconDashboard, IconGoals, IconGrowth, IconLogout, IconMenu,
  IconSettings, IconTasks, IconTracker,
} from "@/components/icons";
import { QuickAddButton } from "@/components/quick-add";

const NAV = [
  { href: "/", label: "Dashboard", Icon: IconDashboard },
  { href: "/tasks", label: "Tasks", Icon: IconTasks },
  { href: "/calendar", label: "Calendar", Icon: IconCalendar },
  { href: "/goals", label: "Goals", Icon: IconGoals },
  { href: "/tracker", label: "Tracker", Icon: IconTracker },
  { href: "/growth", label: "Growth", Icon: IconGrowth },
] as const;
const SETTINGS = { href: "/settings", label: "Settings", Icon: IconSettings } as const;

function useActive() {
  const pathname = usePathname();
  return (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
}

function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[7px] bg-accent text-accent-ink" style={{ width: size, height: size }}>
      <IconCheck size={Math.round(size * 0.58)} />
    </span>
  );
}

function Avatar({ name, size = 26 }: { name: string; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

/** Full sidebar for wide desktop screens. */
export function Sidebar({ name, openTasks }: { name: string; openTasks: number | null }) {
  const isActive = useActive();
  const item = (n: (typeof NAV)[number] | typeof SETTINGS) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={`flex h-9 items-center gap-2.5 rounded-[7px] px-2.5 font-medium ${active ? "bg-raised text-ink" : "text-muted hover:bg-raised/60 hover:text-ink"}`}
      >
        <n.Icon className={active ? "text-accent" : undefined} />
        {n.label}
        {n.href === "/tasks" && openTasks ? <span className="ml-auto font-mono text-[11px] text-dim">{openTasks}</span> : null}
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-[232px] shrink-0 flex-col gap-0.5 border-r border-edge bg-panel px-3.5 py-5">
      <div className="flex items-center gap-2.5 px-2 pb-5">
        <Logo />
        <span className="text-sm font-semibold tracking-[-0.01em]">Tracker</span>
      </div>
      {NAV.map(item)}
      <div className="flex-1" />
      {item(SETTINGS)}
      <div className="mt-2 flex items-center gap-2.5 border-t border-edge pt-3 pr-1.5 pl-2.5">
        <Avatar name={name} />
        <span className="min-w-0 flex-1 truncate text-xs text-muted">{name}</span>
        <form action={logout}>
          <button aria-label="Log out" className="flex size-7 items-center justify-center rounded-md text-dim hover:bg-raised hover:text-ink">
            <IconLogout size={15} />
          </button>
        </form>
      </div>
    </nav>
  );
}

/** Narrow icon rail for the vertical monitor layout. */
export function IconRail({ name }: { name: string }) {
  const isActive = useActive();
  const item = (n: (typeof NAV)[number] | typeof SETTINGS) => {
    const active = isActive(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-label={n.label}
        title={n.label}
        aria-current={active ? "page" : undefined}
        className={`flex size-11 items-center justify-center rounded-[10px] ${active ? "bg-raised text-accent" : "text-muted hover:bg-raised/60 hover:text-ink"}`}
      >
        <n.Icon size={20} />
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="sticky top-0 flex h-dvh w-16 shrink-0 flex-col items-center gap-1.5 border-r border-edge bg-panel py-[18px]">
      <div className="pb-3.5">
        <Logo size={30} />
      </div>
      {NAV.map(item)}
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

/** Top bar with a slide-out drawer, for tablets and small laptops. */
export function TopBar({ name }: { name: string }) {
  const isActive = useActive();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = [...NAV, SETTINGS].find((n) => isActive(n.href));

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-[60px] shrink-0 items-center gap-2 border-b border-edge bg-panel px-4">
        <button
          aria-label="Open navigation"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="flex size-11 items-center justify-center rounded-[10px] hover:bg-raised"
        >
          <IconMenu size={20} />
        </button>
        <div className="flex items-center gap-2.5">
          <Logo size={24} />
          <span className="text-[15px] font-semibold">{current?.label ?? "Tracker"}</span>
        </div>
        <div className="flex-1" />
        <QuickAddButton variant="bar" />
      </header>

      {open && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation">
          <nav aria-label="Main" className="flex w-[280px] flex-col gap-0.5 border-r border-edge bg-panel px-3.5 py-4">
            <div className="flex items-center gap-2.5 px-2 pb-4">
              <Logo />
              <span className="flex-1 text-sm font-semibold">Tracker</span>
              <button aria-label="Close navigation" onClick={() => setOpen(false)} className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-raised">
                <IconClose size={20} />
              </button>
            </div>
            {[...NAV, SETTINGS].map((n) => {
              const active = isActive(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${active ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
                >
                  <n.Icon size={18} className={active ? "text-accent" : undefined} />
                  {n.label}
                </Link>
              );
            })}
            <div className="flex-1" />
            <div className="flex items-center gap-2.5 border-t border-edge pt-3 pl-3">
              <Avatar name={name} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-muted">{name}</span>
              <form action={logout}>
                <button className="flex h-11 items-center gap-2 rounded-lg px-3 text-[13px] text-muted hover:bg-raised hover:text-ink">
                  <IconLogout size={15} /> Log out
                </button>
              </form>
            </div>
          </nav>
          <button aria-label="Close navigation" className="flex-1 bg-black/60" onClick={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

/** Bottom tab bar for phones. */
export function BottomTabs() {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-edge bg-panel pt-2">
      {NAV.slice(0, 5).map((n) => {
        const active = isActive(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-accent" : "text-dim"}`}
          >
            <n.Icon size={22} />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export { Avatar };
