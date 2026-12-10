/**
 * Yearlong check mark. Square = task, round = habit (`round`).
 * Done: filled with a white tick. Open: outline only.
 * (Kept under the old `Diamond` name so every call site picks up the new mark.)
 */
export function Diamond({
  size = 18, done = false, color, fill, dashed = false, round = false, className,
}: {
  size?: number;
  done?: boolean;
  /** Outline (or solid fill when `done`) colour. Defaults: ink when done, ghost-2 when open. */
  color?: string;
  /** Fill for an open mark. */
  fill?: string;
  dashed?: boolean;
  /** Round mark, used for habits. */
  round?: boolean;
  className?: string;
}) {
  const tone = color ?? (done ? (round ? "var(--color-accent)" : "var(--color-solid)") : "var(--color-edge-2)");
  const tick = !color && !round ? "var(--color-solid-ink)" : "#fff";
  const rx = round ? 7 : 2.6;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className={className} style={{ flexShrink: 0 }}>
      <rect
        x={1}
        y={1}
        width={14}
        height={14}
        rx={rx}
        fill={done ? tone : (fill ?? "var(--color-card)")}
        stroke={tone}
        strokeWidth={done ? 0 : 1.8}
        strokeDasharray={dashed ? "2.2 1.8" : undefined}
      />
      {done && <path d="M4.4 8.3l2.4 2.4 4.8-5.2" fill="none" stroke={tick} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** A row of marks: milestone or streak chain. */
export function DiamondChain({ total, done, size = 16 }: { total: number; done: number; size?: number }) {
  const n = Math.max(0, Math.min(total, 12));
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label={`${done} of ${total}`}>
      {Array.from({ length: n }, (_, i) => <Diamond key={i} size={size} done={i < done} color={i < done ? "var(--color-blue)" : undefined} />)}
    </span>
  );
}
