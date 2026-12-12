import { ArrowDownRight, ArrowUpRight, PieChart } from "lucide-react";
import Link from "next/link";
import { DonutChart } from "@/components/charts/donut-chart";
import { TrendChart } from "@/components/charts/trend-chart";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader, Panel } from "@/components/shared/panel";
import { PeriodSelector } from "@/components/layout/period-selector";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { Stat } from "@/components/shared/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UNCATEGORISED_ID } from "@/lib/calculations/categories";
import { isPeriodPreset, type ResolvedPeriod } from "@/lib/finance/periods";
import { formatBasisPoints, type Ratio } from "@/lib/finance/ratio";
import { cn } from "@/lib/utils";
import { categoryTree, expensesModel } from "@/lib/views/expenses";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { CategoryManager } from "./category-manager";

export function ExpensesView({ workspace: w, period }: { workspace: Workspace; period: ResolvedPeriod }) {
  const { currency, locale } = w.settings;
  const m = expensesModel(w, period);
  const link = (href: string) => appHref(w.mode, href);
  const manager = (
    <CategoryManager
      expense={categoryTree(w.categories, w.transactions, "expense")}
      income={categoryTree(w.categories, w.transactions, "income")}
    />
  );

  const header = (
    <PageHeader
      title="Expenses"
      description={`Where your money went · ${period.label}`}
      actions={
        <>
          <PeriodSelector
            today={w.settings.today}
            defaultPeriod={isPeriodPreset(w.settings.defaultPeriod) ? w.settings.defaultPeriod : "this-month"}
            fiscalYearStartMonth={w.settings.fiscalYearStartMonth}
          />
          {manager}
          <AddButton kind="transaction" label="Add expense" variant="default" />
        </>
      }
    />
  );

  if (!m.hasAnySpending) {
    return (
      <>
        {header}
        <EmptyState
          icon={PieChart}
          title="No spending recorded yet"
          action={<AddButton kind="transaction" label="Add expense" variant="default" />}
        >
          Add expenses or import a bank statement. This page then shows where your money goes, by category and month.
        </EmptyState>
      </>
    );
  }

  const changeText = (r: Ratio) => (r.available ? formatBasisPoints(Math.abs(r.basisPoints), 0) : null);
  const top = m.rows.filter((r) => r.spentMinor > 0);
  const slices = top.map((r) => ({ id: r.categoryId, label: r.name, minor: r.spentMinor, shareBp: r.shareBp ?? 0, href: link(r.href) }));
  const monthData = m.months.map((p) => ({ label: p.label, expenses: p.expensesMinor }));
  const monthsTotal = m.months.reduce((a, p) => a + p.expensesMinor, 0);
  const highest = m.months.reduce((best, p) => (p.expensesMinor > best.expensesMinor ? p : best), m.months[0]!);

  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label={`Spent · ${period.label}`}
            minor={m.totalMinor}
            currency={currency}
            locale={locale}
            slip={{
              title: `Spending · ${period.label}`,
              formula: "Posted expenses − refunds, all categories",
              lines: [
                ...top.slice(0, 6).map((r, i) => ({ op: (i === 0 ? "" : "+") as "" | "+", label: r.name, minor: r.spentMinor })),
                ...(top.length > 6
                  ? [
                      {
                        op: "+" as const,
                        label: `${top.length - 6} more categories`,
                        minor: top.slice(6).reduce((a, r) => a + r.spentMinor, 0),
                      },
                    ]
                  : []),
                { op: "=", label: "Spending", minor: m.totalMinor },
              ],
              basis: [
                `${period.start} to ${period.end}.`,
                "Refunds reduce the category they were recorded in.",
                "Pending entries, transfers (including card payments) and balance adjustments are left out.",
              ],
            }}
          />
          <Stat
            label={`Compared with ${m.previous.label}`}
            text={
              m.change.available ? (
                <span className={cn("inline-flex items-center gap-1", m.change.basisPoints > 0 ? "text-expense" : "text-income")}>
                  {m.change.basisPoints > 0 ? (
                    <ArrowUpRight className="size-5" aria-hidden />
                  ) : (
                    <ArrowDownRight className="size-5" aria-hidden />
                  )}
                  {m.change.basisPoints > 0 ? "Up " : "Down "}
                  {changeText(m.change)}
                </span>
              ) : (
                "No earlier spending"
              )
            }
            currency={currency}
            locale={locale}
            hint={
              <>
                <Money minor={m.previousTotalMinor} currency={currency} locale={locale} trim /> spent then
              </>
            }
          />
          <Stat
            label="Average per day"
            minor={m.dailyAverageMinor}
            currency={currency}
            locale={locale}
            hint={`Over ${m.elapsedDays} ${m.elapsedDays === 1 ? "day" : "days"} so far`}
            slip={{
              title: "Average per day",
              formula: "Spending ÷ days elapsed in the period",
              lines: [
                { op: "", label: "Spending", minor: m.totalMinor },
                { op: "÷", label: "Days elapsed", text: String(m.elapsedDays) },
                { op: "=", label: "Per day (rounded to the paisa)", minor: m.dailyAverageMinor },
              ],
              basis: ["Days run from the start of the period to today, or to its end if it is over."],
            }}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="By category" description="Select a category to see its transactions">
            {m.totalMinor > 0 ? (
              <DonutChart
                title={`Spending by category, ${period.label}`}
                summary={`${top[0]?.name ?? "—"} is the largest share of ${top.length} categories.`}
                slices={slices}
                totalMinor={m.totalMinor}
                totalLabel="Spent"
                currency={currency}
                locale={locale}
              />
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">No spending in this period.</p>
            )}
          </Panel>
          <Panel title="Month by month" description="Spending in each of the last six months">
            <TrendChart
              kind="bars"
              title="Monthly spending"
              summary={`Highest in ${highest.label}. ${m.months.length} months shown.`}
              data={monthData}
              xKey="label"
              series={[{ key: "expenses", label: "Spending", color: 0 }]}
              legendTotals={{ expenses: monthsTotal }}
              currency={currency}
              locale={locale}
            />
          </Panel>
        </div>

        <Panel
          title="Categories"
          description={`${period.label} compared with ${m.previous.label}`}
          action={
            m.uncategorisedMinor > 0 ? (
              <Link
                href={link(`/transactions?category=${UNCATEGORISED_ID}&from=${period.start}&to=${period.end}`)}
                className="text-sm font-medium text-warning hover:underline"
              >
                Sort out uncategorised
              </Link>
            ) : undefined
          }
        >
          <Table>
            <caption className="sr-only">Spending by category with the change from the previous period</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Category</TableHead>
                <TableHead numeric className="hidden sm:table-cell">
                  Share
                </TableHead>
                <TableHead numeric>{period.label}</TableHead>
                <TableHead numeric className="hidden sm:table-cell">
                  {m.previous.label}
                </TableHead>
                <TableHead numeric>Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {m.rows.map((r) => {
                // Same colour as the chart: the five largest in fixed order, the rest grey ("Other").
                const rank = top.findIndex((t) => t.categoryId === r.categoryId);
                const swatch = rank >= 0 && rank < 5 ? `var(--chart-${rank + 1})` : "var(--muted-foreground)";
                return <CategoryRows key={r.categoryId} row={r} swatch={swatch} link={link} currency={currency} locale={locale} />;
              })}
              <TableRow className="font-semibold hover:bg-transparent">
                <TableCell>Total</TableCell>
                <TableCell numeric className="hidden sm:table-cell">
                  100%
                </TableCell>
                <TableCell numeric>
                  <Money minor={m.totalMinor} currency={currency} locale={locale} />
                </TableCell>
                <TableCell numeric className="hidden sm:table-cell">
                  <Money minor={m.previousTotalMinor} currency={currency} locale={locale} />
                </TableCell>
                <TableCell numeric>
                  <Change ratio={m.change} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Panel>
      </div>
    </>
  );
}

function CategoryRows({
  row: r,
  swatch,
  link,
  currency,
  locale,
}: {
  row: ReturnType<typeof expensesModel>["rows"][number];
  swatch: string;
  link: (href: string) => string;
  currency: string;
  locale: string;
}) {
  return (
    <>
      <TableRow>
        <TableCell>
          <span className="flex flex-wrap items-center gap-x-2">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: swatch }} />
            <Link href={link(r.href)} className="font-medium hover:underline">
              {r.name}
            </Link>
            {r.entryCount > 0 && (
              <span className="text-xs text-muted-foreground">
                {r.entryCount} {r.entryCount === 1 ? "entry" : "entries"}
              </span>
            )}
          </span>
        </TableCell>
        <TableCell numeric className="hidden text-muted-foreground sm:table-cell">
          {r.shareBp !== null ? formatBasisPoints(r.shareBp, 0) : "—"}
        </TableCell>
        <TableCell numeric>
          <Money minor={r.spentMinor} currency={currency} locale={locale} />
        </TableCell>
        <TableCell numeric className="hidden text-muted-foreground sm:table-cell">
          <Money minor={r.previousMinor} currency={currency} locale={locale} />
        </TableCell>
        <TableCell numeric>
          <Change ratio={r.change} />
        </TableCell>
      </TableRow>
      {r.children.map((c) => (
        <TableRow key={c.categoryId} className="text-muted-foreground">
          <TableCell className="pl-7!">
            <Link href={link(c.href)} className="hover:underline">
              {c.name}
            </Link>
          </TableCell>
          <TableCell numeric className="hidden sm:table-cell" />
          <TableCell numeric>
            <Money minor={c.spentMinor} currency={currency} locale={locale} />
          </TableCell>
          <TableCell numeric className="hidden sm:table-cell" />
          <TableCell numeric />
        </TableRow>
      ))}
    </>
  );
}

/** Spending change in words and an arrow: up is shown in the expense colour, down in the income colour. */
function Change({ ratio }: { ratio: Ratio }) {
  if (!ratio.available) return <span className="text-xs text-muted-foreground">new</span>;
  if (ratio.basisPoints === 0) return <span className="text-muted-foreground">no change</span>;
  const up = ratio.basisPoints > 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-expense" : "text-income")}>
      {up ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
      <span className="sr-only">{up ? "up" : "down"}</span>
      {formatBasisPoints(Math.abs(ratio.basisPoints), 0)}
    </span>
  );
}
