import Link from "next/link";

/** Common page wrapper: consistent padding, room for the phone tab bar. */
export function Page({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-5 px-4 pt-5 pb-[calc(110px+env(safe-area-inset-bottom))] text-sm sm:px-6 sm:pt-6 sm:pb-10 min-[1440px]:px-8 min-[1440px]:pt-7 ${className}`}>
      {children}
    </div>
  );
}

export function PageTitle({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em] sm:text-2xl">{children}</h1>
      {sub && <div className="text-[13px] text-muted">{sub}</div>}
    </div>
  );
}

export function TabLinks({
  label, items, size = "md",
}: { label: string; items: { label: React.ReactNode; href: string; active: boolean }[]; size?: "sm" | "md" }) {
  return (
    <div role="tablist" aria-label={label} className="flex w-fit max-w-full overflow-x-auto rounded-lg border border-edge bg-panel p-1">
      {items.map((it) => (
        <Link
          key={it.href}
          role="tab"
          aria-selected={it.active}
          href={it.href}
          scroll={false}
          className={`flex shrink-0 items-center gap-1.5 rounded-md font-medium whitespace-nowrap ${size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-3.5"} ${it.active ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

export function Chip({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "accent" | "warn" | "gcal" | "med" }) {
  const tones = {
    default: "bg-raised text-muted",
    accent: "bg-accent/12 text-accent",
    warn: "bg-warn/12 text-warn-ink",
    gcal: "bg-gcal/14 text-gcal-ink",
    med: "bg-med/10 text-med",
  };
  return <span className={`inline-flex h-[22px] shrink-0 items-center gap-1 rounded-md px-2 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export const btn = {
  primary:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60",
  secondary:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-edge bg-card px-3.5 font-medium text-ink hover:bg-raised disabled:opacity-60",
  ghost: "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 font-medium text-muted hover:bg-raised hover:text-ink",
  danger:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-warn/30 px-3.5 font-medium text-warn-ink hover:bg-warn/10",
  icon: "inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink",
};

export const field =
  "h-10 w-full min-w-0 rounded-lg border border-edge-2 bg-card px-3 text-ink outline-none placeholder:text-dim focus:border-accent";

export function Card({ label, className = "", children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className={`flex min-w-0 flex-col rounded-xl border border-edge bg-card ${className}`}>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-dim">{children}</p>;
}

export function ProgressBar({ pct, className = "" }: { pct: number; className?: string }) {
  return (
    <div className={`h-1 rounded-sm bg-edge ${className}`}>
      <div className="h-1 rounded-sm bg-accent" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

/** Builds a URL from the current params with overrides (null removes). */
export function withParams(base: string, current: Record<string, string | undefined>, overrides: Record<string, string | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) if (v) p.set(k, v);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null) p.delete(k);
    else p.set(k, v);
  }
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}
