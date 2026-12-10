import Link from "next/link";

/** Common page wrapper: consistent padding, room for the phone tab bar. */
export function Page({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-6 px-5 pt-6 pb-[calc(110px+env(safe-area-inset-bottom))] text-[15px] sm:px-10 sm:pt-7 sm:pb-10 ${className}`}>
      {children}
    </div>
  );
}

/** Page heading: optional small kicker, big condensed title, one plain line under it. */
export function PageTitle({ children, sub, kicker }: { children: React.ReactNode; sub?: React.ReactNode; kicker?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      {kicker && <div className="text-[15px] font-semibold text-muted">{kicker}</div>}
      <h1 className="font-cond text-[44px] leading-[.9] sm:text-[60px]">{children}</h1>
      {sub && <div className="mt-2 text-[15px] text-muted">{sub}</div>}
    </div>
  );
}

/** Card heading: semi-condensed, bold, 15px. */
export function CardTitle({ children, id, className = "" }: { children: React.ReactNode; id?: string; className?: string }) {
  return <h2 id={id} className={`font-semicond m-0 text-[15px] ${className}`}>{children}</h2>;
}

export function TabLinks({
  label, items, size = "md",
}: { label: string; items: { label: React.ReactNode; href: string; active: boolean }[]; size?: "sm" | "md" }) {
  return (
    <div role="tablist" aria-label={label} className="flex w-fit max-w-full overflow-x-auto rounded-[10px] bg-active p-1">
      {items.map((it) => (
        <Link
          key={it.href}
          role="tab"
          aria-selected={it.active}
          href={it.href}
          scroll={false}
          className={`flex shrink-0 items-center gap-1.5 rounded-lg whitespace-nowrap ${size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-3.5"} font-semibold ${it.active ? "bg-card font-bold text-ink shadow-[0_1px_2px_rgba(20,20,20,.12)]" : "text-muted hover:text-ink"}`}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

export function Chip({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "accent" | "warn" | "gcal" | "med" }) {
  const tones = {
    default: "border border-edge bg-card text-ink",
    accent: "bg-accent-soft text-accent-hover",
    warn: "bg-accent-soft text-warn-ink",
    gcal: "bg-blue-soft text-blue",
    med: "border border-edge bg-card text-muted",
  };
  return <span className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-bold ${tones[tone]}`}>{children}</span>;
}

export const btn = {
  primary:
    "inline-flex h-10 items-center justify-center gap-1.5 rounded-[9px] bg-solid px-4 font-bold text-solid-ink hover:opacity-90 disabled:opacity-60",
  secondary:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-edge-2 bg-card px-3.5 font-semibold text-ink hover:bg-raised disabled:opacity-60",
  ghost: "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 font-medium text-muted hover:bg-raised hover:text-ink",
  danger:
    "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-warn/40 px-3.5 font-semibold text-warn-ink hover:bg-accent-soft",
  icon: "inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink",
};

export const field =
  "h-11 w-full min-w-0 rounded-[9px] border border-edge-2 bg-card px-3 text-ink outline-none placeholder:text-dim focus:border-blue";

export function Card({ label, className = "", children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card ${className}`}>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-dim">{children}</p>;
}

export function ProgressBar({ pct, className = "" }: { pct: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-[3px] bg-active ${className}`}>
      <div className="h-1.5 rounded-[3px] bg-blue" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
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
