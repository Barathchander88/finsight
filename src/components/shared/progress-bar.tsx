import { cn } from "@/lib/utils";

const toneClass = {
  default: "bg-primary",
  income: "bg-income",
  savings: "bg-savings",
  invest: "bg-invest",
  warning: "bg-warning",
  expense: "bg-expense",
} as const;

/**
 * A thin meter for a share of a whole, in basis points (0–10,000). The label
 * is announced; the bar itself is decoration, so the figure must also appear
 * as text nearby.
 */
export function ProgressBar({
  bp,
  tone = "default",
  label,
  className,
  markerBp,
}: {
  bp: number;
  tone?: keyof typeof toneClass;
  label: string;
  className?: string;
  /** Optional tick, e.g. an alert threshold. */
  markerBp?: number;
}) {
  const width = Math.min(Math.max(bp, 0), 10_000) / 100;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500", toneClass[tone])} style={{ width: `${width}%` }} />
      {markerBp !== undefined && (
        <div
          aria-hidden
          className="absolute top-0 h-full w-0.5 bg-foreground/50"
          style={{ left: `calc(${Math.min(Math.max(markerBp, 0), 10_000) / 100}% - 1px)` }}
        />
      )}
    </div>
  );
}
