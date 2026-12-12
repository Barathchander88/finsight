import { ArrowRight, CalendarX2, CircleAlert, CircleCheck, Compass } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/panel";
import { CalcSlipPopover } from "@/components/shared/calc-slip";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import type { IsoDate } from "@/lib/finance/dates";
import { formatRatio } from "@/lib/finance/ratio";
import { monthlyReview, type ReviewBullet, reviewMonthOptions } from "@/lib/intelligence/monthly-review";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { cn } from "@/lib/utils";
import { ReviewMonthPicker } from "./review-month-picker";
import { ComputedNote } from "./safe-to-spend-hero";

const SECTIONS = [
  { key: "wins", title: "Wins", Icon: CircleCheck, tone: "text-income", empty: "Nothing to celebrate by these rules this month." },
  { key: "watch", title: "Watch", Icon: CircleAlert, tone: "text-warning", empty: "Nothing flagged." },
  { key: "next", title: "Next month", Icon: Compass, tone: "text-lavender", empty: "Nothing to change: keep the same plan." },
] as const;

/** /review: one month's wins, things to watch and next steps, each with its figures. */
export function ReviewView({ workspace: w, month }: { workspace: Workspace; month: IsoDate }) {
  const { currency, locale } = w.settings;
  const review = monthlyReview(w, month);
  const t = review.totals;
  const figures = [
    { label: "Income", minor: t.incomeMinor, prev: review.previous?.incomeMinor },
    { label: "Spending", minor: t.expensesMinor, prev: review.previous?.expensesMinor },
    { label: "Kept", minor: t.netMinor, prev: review.previous?.netMinor },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Monthly review"
        description="What went well, what to watch and what to do next, for any of the last twelve months."
        actions={<ReviewMonthPicker value={month.slice(0, 7)} options={reviewMonthOptions(w)} />}
      />

      {!review.hasData ? (
        <EmptyState icon={CalendarX2} title={`No records for ${review.label}`}>
          {review.notes[0]}
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="review-figures" className="border-t border-rule pt-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="review-figures" className="text-[17px] font-semibold">
                  {review.label} in figures
                </h2>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  {review.previous ? `Against ${review.previousLabel}` : `Nothing recorded for ${review.previousLabel} to compare with`}
                </p>
              </div>
              <CalcSlipPopover slip={review.totalsSlip} currency={currency} locale={locale} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] bg-rule shadow-[0_0_0_1px_var(--rule)] md:grid-cols-4">
              {figures.map((f) => (
                <div key={f.label} className="bg-card px-4 py-3">
                  <dt className="text-[13px] text-muted-foreground">{f.label}</dt>
                  <dd className="mt-1 text-[1.4rem] leading-none">
                    <Money
                      minor={f.minor}
                      currency={currency}
                      locale={locale}
                      display
                      trim
                      tone={f.label === "Kept" ? "auto" : "default"}
                    />
                  </dd>
                  {f.prev !== undefined && (
                    <dd className="mt-1 text-[12px] text-muted-foreground">
                      <Money minor={f.prev} currency={currency} locale={locale} trim /> before
                    </dd>
                  )}
                </div>
              ))}
              <div className="bg-card px-4 py-3">
                <dt className="text-[13px] text-muted-foreground">Savings rate</dt>
                <dd className="figure mt-1 text-[1.4rem] leading-none">{formatRatio(t.savingsRate) ?? "—"}</dd>
                {review.previous && (
                  <dd className="mt-1 text-[12px] text-muted-foreground">{formatRatio(review.previous.savingsRate) ?? "—"} before</dd>
                )}
              </div>
            </dl>
          </section>

          <div className="grid items-start gap-8 lg:grid-cols-3">
            {SECTIONS.map((s) => (
              <ReviewSection
                key={s.key}
                id={`review-${s.key}`}
                title={s.key === "next" ? `Next month: ${review.nextLabel}` : s.title}
                Icon={s.Icon}
                tone={s.tone}
                bullets={review[s.key]}
                empty={s.empty}
                currency={currency}
                locale={locale}
              />
            ))}
          </div>

          {review.notes.length > 0 && (
            <ul className="space-y-1 text-[13px] text-muted-foreground">
              {review.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="text-[13px]">
            <Link className="text-lavender underline-offset-4 hover:underline" href={appHref(w.mode, "/reports")}>
              Full statements for {review.label}
            </Link>{" "}
            are on the Reports page.
          </p>
        </>
      )}
      <ComputedNote />
    </div>
  );
}

function ReviewSection({
  id,
  title,
  Icon,
  tone,
  bullets,
  empty,
  currency,
  locale,
}: {
  id: string;
  title: string;
  Icon: typeof CircleCheck;
  tone: string;
  bullets: ReviewBullet[];
  empty: string;
  currency: string;
  locale: string;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 border-t border-rule pt-5">
      <h2 id={id} className="flex items-center gap-2 text-[17px] font-semibold">
        <Icon className={cn("size-4.5", tone)} aria-hidden />
        {title}
      </h2>
      {bullets.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {bullets.map((b) => (
            <li key={b.id} className="flex items-start gap-2 py-2.5 text-sm">
              <p className="min-w-0 flex-1">
                {b.text}
                {b.href && (
                  <Link href={b.href} className="ml-1 inline-flex items-center align-middle text-lavender" aria-label={`Open: ${b.text}`}>
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                )}
              </p>
              <div className="-mt-1 shrink-0">
                <CalcSlipPopover slip={b.slip} currency={currency} locale={locale} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
