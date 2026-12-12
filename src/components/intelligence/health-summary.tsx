import { CalcSlipPopover } from "@/components/shared/calc-slip";
import type { MoneyHealth } from "@/lib/intelligence/health-score";
import { BandLabel, HealthMeter } from "./health-meter";

/** Score, band, meter and the factors with the most points to gain. */
export function HealthSummary({
  health,
  currency,
  locale,
  limit = 3,
}: {
  health: MoneyHealth;
  currency: string;
  locale: string;
  limit?: number;
}) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-3">
          {health.score === null ? (
            <p className="text-[15px] font-medium text-muted-foreground">Not enough history yet</p>
          ) : (
            <>
              <p className="figure text-[2.75rem] leading-none font-semibold">
                {health.score}
                <span className="sr-only"> out of 100</span>
              </p>
              {health.band && <BandLabel band={health.band} className="text-[15px]" />}
            </>
          )}
        </div>
        <CalcSlipPopover slip={health.slip} currency={currency} locale={locale} label="How the money health score is calculated" />
      </div>
      {health.score === null && health.reason && <p className="mt-1 text-[13px] text-muted-foreground">{health.reason}</p>}

      <HealthMeter score={health.score} className="mt-4" />

      <ul className="mt-3 divide-y divide-rule">
        {health.top.slice(0, limit).map((f) => (
          <li key={f.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{f.label}</p>
              <p className="text-[13px] text-muted-foreground">{f.figure}</p>
            </div>
            <p className="figure shrink-0 text-right text-[15px]">
              {f.points === null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <>
                  {f.points}
                  <span className="text-muted-foreground">/{f.weight}</span>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
