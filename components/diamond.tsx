/** The Bandha stepped ikat diamond, on a 14-unit grid. Filled turmeric = done; outline = open. Nothing else uses the shape. */
const POINTS = "6,0 8,0 8,2 10,2 10,4 12,4 12,6 14,6 14,8 12,8 12,10 10,10 10,12 8,12 8,14 6,14 6,12 4,12 4,10 2,10 2,8 0,8 0,6 2,6 2,4 4,4 4,2 6,2";

export function Diamond({
  size = 18, done = false, color, fill, dashed = false, className,
}: {
  size?: number;
  done?: boolean;
  /** Outline (or solid fill when `done`) colour. Defaults: turmeric when done, faint when open. */
  color?: string;
  /** Fill for an open diamond (e.g. raised-2). */
  fill?: string;
  dashed?: boolean;
  className?: string;
}) {
  const tone = color ?? (done ? "var(--color-done)" : "var(--color-dim)");
  return (
    <svg width={size} height={size} viewBox="-1 -1 16 16" aria-hidden="true" className={className} style={{ flexShrink: 0 }}>
      <polygon
        points={POINTS}
        fill={done ? tone : (fill ?? "none")}
        stroke={done ? "none" : tone}
        strokeWidth={1.5}
        strokeDasharray={dashed ? "2 1.6" : undefined}
        strokeLinejoin="miter"
      />
    </svg>
  );
}

/** A row of diamonds touching tip to tip: milestone or streak chain. */
export function DiamondChain({ total, done, size = 16 }: { total: number; done: number; size?: number }) {
  const n = Math.max(0, Math.min(total, 12));
  return (
    <span className="inline-flex items-center" style={{ gap: 0 }} role="img" aria-label={`${done} of ${total}`}>
      {Array.from({ length: n }, (_, i) => <Diamond key={i} size={size} done={i < done} />)}
    </span>
  );
}
