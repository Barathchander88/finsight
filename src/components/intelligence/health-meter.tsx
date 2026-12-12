import { CircleAlert, CircleCheck, CircleDot, TriangleAlert } from "lucide-react";
import { type HealthBand, BAND_LABELS } from "@/lib/intelligence/health-score";
import { cn } from "@/lib/utils";

const TICKS = [40, 60, 80] as const;

/** Band colour and icon: status colour always comes with an icon and its label. */
export const BAND_STYLE: Record<HealthBand, { text: string; Icon: typeof CircleCheck }> = {
  strong: { text: "text-income", Icon: CircleCheck },
  steady: { text: "text-savings", Icon: CircleDot },
  stretched: { text: "text-warning", Icon: TriangleAlert },
  "at-risk": { text: "text-expense", Icon: CircleAlert },
};

export function BandLabel({ band, className }: { band: HealthBand; className?: string }) {
  const { text, Icon } = BAND_STYLE[band];
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium", text, className)}>
      <Icon className="size-4" aria-hidden />
      {BAND_LABELS[band]}
    </span>
  );
}

/**
 * A 0–100 bar with ticks at the band edges (40, 60, 80). The fill is the
 * brand lavender: identity, not a verdict. The band label beside the score
 * carries the meaning.
 */
export function HealthMeter({ score, className }: { score: number | null; className?: string }) {
  const value = score === null ? 0 : Math.min(Math.max(score, 0), 100);
  return (
    <div className={cn("w-full", className)}>
      <div
        role="meter"
        aria-label="Money health score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score ?? undefined}
        aria-valuetext={score === null ? "Not enough history yet" : `${score} out of 100`}
        className="relative h-2.5 w-full rounded-full bg-muted"
      >
        {score !== null && <div className="h-full rounded-full bg-lavender" style={{ width: `${value}%` }} />}
        {TICKS.map((t) => (
          <span key={t} aria-hidden className="absolute -top-1 h-[1.125rem] w-px bg-foreground/35" style={{ left: `${t}%` }} />
        ))}
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 text-[11px] text-muted-foreground">
        <span className="absolute left-0">0</span>
        {TICKS.map((t) => (
          <span key={t} className="figure absolute -translate-x-1/2" style={{ left: `${t}%` }}>
            {t}
          </span>
        ))}
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}
