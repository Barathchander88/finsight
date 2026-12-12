import { ArrowRight, CircleDashed } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/panel";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { ProgressBar } from "@/components/shared/progress-bar";
import { HEALTH_WEIGHTS, MIN_POSSIBLE_POINTS, moneyHealth, NOT_ENOUGH_HISTORY } from "@/lib/intelligence/health-score";
import type { Workspace } from "@/lib/workspace/types";
import { BandLabel, HealthMeter } from "./health-meter";
import { ComputedNote } from "./safe-to-spend-hero";

const BANDS = [
  { range: "80–100", label: "Strong" },
  { range: "60–79", label: "Steady" },
  { range: "40–59", label: "Stretched" },
  { range: "0–39", label: "At risk" },
] as const;

/** /health: the score, every factor with its points, figure, reason and next step. */
export function HealthView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale } = w.settings;
  const health = moneyHealth(w);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Money health"
        description="A score from 0 to 100 built from six factors in your own records. Factors without enough history are left out, never guessed."
      />

      <section aria-labelledby="health-score-title" className="guilloche rounded-[20px] bg-lavender-soft px-5 py-6 sm:px-7 md:px-9 md:py-8">
        <div className="flex items-start justify-between gap-3">
          <h2 id="health-score-title" className="text-[15px] font-semibold">
            Your score
          </h2>
          <CalcSlipPopover slip={health.slip} currency={currency} locale={locale} label="How the money health score is calculated" />
        </div>
        {health.score === null ? (
          <>
            <p className="mt-3 text-[1.75rem] leading-tight font-semibold">{NOT_ENOUGH_HISTORY}</p>
            <p className="mt-1 max-w-xl text-sm text-foreground/75">{health.reason}</p>
          </>
        ) : (
          <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="figure-hero text-[clamp(3.5rem,14vw,6rem)]">
              {health.score}
              <span className="sr-only"> out of 100</span>
            </p>
            {health.band && <BandLabel band={health.band} className="text-[17px]" />}
          </div>
        )}
        <HealthMeter score={health.score} className="mt-5 max-w-2xl" />
        <p className="mt-3 text-[13px] text-foreground/75">
          {health.earned} of {health.possible} points earned
          {health.possible < 100 ? ` (${100 - health.possible} points left out for lack of data)` : ""}.
        </p>
        <ComputedNote className="mt-1 text-foreground/70" />
      </section>

      <section aria-labelledby="factors-title">
        <h2 id="factors-title" className="text-[17px] font-semibold">
          The six factors
        </h2>
        <ol className="mt-3 divide-y divide-rule border-y border-rule">
          {health.factors.map((f) => (
            <li key={f.id} className="grid gap-3 py-5 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-8">
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-[15px] font-semibold">{f.label}</h3>
                  <p className="figure text-[17px]">
                    {f.points === null ? (
                      <span className="text-muted-foreground">— / {f.weight}</span>
                    ) : (
                      <>
                        {f.points}
                        <span className="text-muted-foreground"> / {f.weight}</span>
                      </>
                    )}
                  </p>
                </div>
                {f.points === null ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <CircleDashed className="size-3.5" aria-hidden />
                    Left out of the score
                  </p>
                ) : (
                  <ProgressBar
                    bp={Math.round((f.points * 10_000) / f.weight)}
                    label={`${f.label}: ${f.points} of ${f.weight} points`}
                    className="mt-2.5"
                  />
                )}
              </div>
              <div className="min-w-0 space-y-1.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{f.figure}</p>
                  <div className="-mt-1 shrink-0">
                    <CalcSlipPopover slip={f.slip} currency={currency} locale={locale} />
                  </div>
                </div>
                <p className="text-muted-foreground">{f.why}</p>
                <p>
                  <Link href={f.href} className="group inline-flex items-start gap-1.5 font-medium text-lavender hover:underline">
                    <ArrowRight className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>{f.action}</span>
                  </Link>
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="score-rules-title" className="grid gap-6 border-t border-rule pt-5 md:grid-cols-2">
        <div>
          <h2 id="score-rules-title" className="text-[17px] font-semibold">
            How the score works
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Score = points earned ÷ points possible × 100, rounded. A factor without enough data is left out of both, and with fewer than{" "}
            {MIN_POSSIBLE_POINTS} points possible there is no score.
          </p>
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Points each factor is worth</caption>
            <tbody>
              {health.factors.map((f) => (
                <tr key={f.id} className="border-b border-rule last:border-0">
                  <th scope="row" className="py-2 text-left font-normal">
                    {f.label}
                  </th>
                  <td className="figure py-2 text-right">{HEALTH_WEIGHTS[f.id]} points</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h2 className="text-[17px] font-semibold">Bands</h2>
          <table className="mt-3 w-full text-sm">
            <caption className="sr-only">Score bands</caption>
            <tbody>
              {BANDS.map((b) => (
                <tr key={b.label} className="border-b border-rule last:border-0">
                  <th scope="row" className="py-2 text-left font-normal">
                    {b.label}
                  </th>
                  <td className="figure py-2 text-right">{b.range}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
