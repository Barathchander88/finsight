import { LineChart } from "lucide-react";
import { PageHeader, Panel } from "@/components/shared/panel";
import { DonutChart } from "@/components/charts/donut-chart";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat } from "@/components/shared/stat";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { STALE_VALUATION_DAYS } from "@/lib/calculations/investments";
import { formatDate } from "@/lib/finance/dates";
import { formatBasisPoints, formatRatio } from "@/lib/finance/ratio";
import { ASSET_TYPE_LABELS } from "@/lib/validation/investments";
import { investmentsView } from "@/lib/views/investments";
import type { Workspace } from "@/lib/workspace/types";
import { AddHoldingButton, HoldingActions } from "./holding-actions";

export function InvestmentsView({ workspace: w }: { workspace: Workspace }) {
  const { currency, locale, dateFormat } = w.settings;
  const v = investmentsView(w);
  const p = v.portfolio;
  const ret = formatRatio(p.simpleReturn, 1, "always");

  return (
    <>
      <PageHeader
        title="Investments"
        description="What you've put in and what it's worth, by the values you enter. FinSight never fetches prices or tells you what to buy."
        actions={<AddHoldingButton />}
      />

      {p.holdings.length === 0 ? (
        <EmptyState icon={LineChart} title="Add your first investment" action={<AddHoldingButton />}>
          Mutual funds, stocks, fixed deposits, gold: add each with the amount invested and, if you know it, today&apos;s value.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Amount invested"
              minor={p.investedMinor}
              currency={currency}
              locale={locale}
              hint={`${p.holdings.length} holdings`}
            />
            <Stat
              label="Current value"
              minor={p.valueMinor}
              currency={currency}
              locale={locale}
              tone="invest"
              hint={
                p.unvaluedCount > 0
                  ? `${p.unvaluedCount} without a value counted at cost`
                  : p.oldestValuation
                    ? `Oldest value from ${formatDate(p.oldestValuation, dateFormat)}`
                    : undefined
              }
              slip={{
                title: "Current value",
                formula: "Sum of the latest value you entered for each holding",
                lines: p.holdings.map((h, i) => ({
                  op: i === 0 ? "" : "+",
                  label: h.valued ? h.name : `${h.name} (at cost)`,
                  minor: h.valueMinor,
                })),
                basis: ["Values are the ones you entered, with their dates.", "Holdings without a value count at the amount invested."],
              }}
            />
            <Stat
              label="Gain (simple)"
              minor={p.gainMinor}
              currency={currency}
              locale={locale}
              tone="auto"
              hint={ret ? `${ret} on valued holdings · not annualised` : "No valued holdings yet"}
              slip={{
                title: "Simple gain and return",
                formula: "Gain = value − invested; return = gain ÷ invested × 100",
                lines: [
                  { op: "", label: "Value of valued holdings", minor: p.valuedValueMinor },
                  { op: "−", label: "Invested in them", minor: p.valuedInvestedMinor },
                  { op: "=", label: "Gain", minor: p.gainMinor },
                  { op: "÷", label: "Invested", text: ret ? `= ${ret}` : "no return without a value" },
                ],
                basis: [
                  "Only holdings with a value entered; those without one would show a false 0%.",
                  "A simple return, not annualised and not XIRR: it ignores when each amount went in.",
                ],
              }}
            />
          </div>

          {p.staleCount > 0 && (
            <p className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm">
              {p.staleCount} value{p.staleCount === 1 ? " is" : "s are"} more than {STALE_VALUATION_DAYS} days old. Update them for an
              accurate net worth.
            </p>
          )}

          <div className="grid gap-6 lg:grid-cols-5">
            <Panel title="Allocation" description="Share of current value by type" className="lg:col-span-2">
              <DonutChart
                title="Allocation by type"
                summary={`Current value split across ${v.slices.length} investment types.`}
                slices={v.slices}
                totalMinor={p.valueMinor}
                totalLabel="Current value"
                labelColumn="Asset type"
                currency={currency}
                locale={locale}
              />
            </Panel>
            <Panel title="Holdings" description="Largest first" className="lg:col-span-3" bodyClassName="px-0 pb-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Holding</TableHead>
                    <TableHead numeric className="hidden sm:table-cell">
                      Invested
                    </TableHead>
                    <TableHead numeric>Value</TableHead>
                    <TableHead numeric>Gain</TableHead>
                    <TableHead className="pr-5">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.holdings.map((h) => {
                    const holding = v.holdings.get(h.id);
                    const stale = h.valuationAgeDays !== null && h.valuationAgeDays > STALE_VALUATION_DAYS;
                    return (
                      <TableRow key={h.id}>
                        <TableCell className="pl-5">
                          <p className="font-medium">{h.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {ASSET_TYPE_LABELS[h.assetType as keyof typeof ASSET_TYPE_LABELS] ?? h.assetType}
                            {holding?.institution ? ` · ${holding.institution}` : ""}
                            {holding?.units ? ` · ${holding.units.replace(/\.?0+$/, "")} units` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground sm:hidden">
                            Invested <Money minor={h.investedMinor} currency={currency} locale={locale} />
                          </p>
                        </TableCell>
                        <TableCell numeric className="hidden sm:table-cell">
                          <Money minor={h.investedMinor} currency={currency} locale={locale} />
                        </TableCell>
                        <TableCell numeric>
                          <Money minor={h.valueMinor} currency={currency} locale={locale} />
                          <p className="mt-0.5 flex justify-end">
                            {!h.valued ? (
                              <StatusBadge tone="muted">No value · at cost</StatusBadge>
                            ) : stale ? (
                              <StatusBadge tone="warning">{h.valuationAgeDays} days old</StatusBadge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {h.valuationDate ? `as of ${formatDate(h.valuationDate, dateFormat)}` : ""}
                              </span>
                            )}
                          </p>
                        </TableCell>
                        <TableCell numeric>
                          {h.gainMinor === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <>
                              <Money minor={h.gainMinor} currency={currency} locale={locale} signDisplay="always" tone="auto" />
                              <p className="text-xs text-muted-foreground">
                                {h.simpleReturn ? (formatRatio(h.simpleReturn, 1, "always") ?? "—") : "—"}
                              </p>
                            </>
                          )}
                        </TableCell>
                        <TableCell className="pr-5">{holding && <HoldingActions holding={holding} />}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell className="pl-5 font-semibold">Total</TableCell>
                    <TableCell numeric className="hidden font-semibold sm:table-cell">
                      <Money minor={p.investedMinor} currency={currency} locale={locale} />
                    </TableCell>
                    <TableCell numeric className="font-semibold">
                      <Money minor={p.valueMinor} currency={currency} locale={locale} />
                    </TableCell>
                    <TableCell numeric className="font-semibold">
                      <Money minor={p.gainMinor} currency={currency} locale={locale} signDisplay="always" tone="auto" />
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
              <p className="px-5 pt-3 text-xs text-muted-foreground">
                Returns are simple (gain ÷ invested), not annualised and not XIRR. The total gain covers valued holdings only
                {p.unvaluedCount > 0 ? `; ${p.unvaluedCount} without a value ${p.unvaluedCount === 1 ? "is" : "are"} left out` : ""}.
                {v.slices[0] ? ` Largest type: ${v.slices[0].label}, ${formatBasisPoints(v.slices[0].shareBp, 0)} of the value.` : ""}
              </p>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
