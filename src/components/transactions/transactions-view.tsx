import { ChevronLeft, ChevronRight, Download, ReceiptText, Upload } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Stat } from "@/components/shared/stat";
import { Button } from "@/components/ui/button";
import { formatDate, toIsoDate } from "@/lib/finance/dates";
import { filtersToParams, hasActiveFilters, PAGE_SIZES } from "@/lib/transactions/query";
import { transactionsPage } from "@/lib/views/transactions";
import { accountOptions, categoryOptions } from "@/lib/workspace/prefs";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { cn } from "@/lib/utils";
import { TransactionFiltersBar } from "./transaction-filters";
import { TransactionsTable } from "./transactions-table";

type Params = Record<string, string | string[] | undefined>;

export function TransactionsView({ workspace: w, params }: { workspace: Workspace; params: Params }) {
  const { currency, locale, dateFormat } = w.settings;
  const model = transactionsPage(w, params);
  const { filters, page, totals } = model;
  const base = appHref(w.mode, "/transactions");
  const filtered = hasActiveFilters(filters);

  const exportParams = filtersToParams({ ...filters, page: 1, size: 25 });
  const exportBase = w.mode === "preview" ? "/preview/transactions/export" : "/api/v1/transactions/export";
  const exportHref = `${exportBase}${exportParams.size ? `?${exportParams.toString()}` : ""}`;

  const accounts = accountOptions(w, { includeArchived: true });
  const cats = { expense: categoryOptions(w, "expense"), income: categoryOptions(w, "income") };
  const batches = w.importBatches
    .filter((b) => b.status === "completed")
    .map((b) => ({ id: b.id, label: `${b.filename} · ${formatDate(toIsoDate(b.createdAt.slice(0, 10)), dateFormat)}` }));

  const pageHref = (n: number, size = page.size) => {
    const p = filtersToParams({ ...filters, page: n, size });
    return p.size ? `${base}?${p.toString()}` : base;
  };

  const scope = filtered ? "matching your filters" : "in your records";

  return (
    <>
      <PageHeader
        title="Transactions"
        description="Every income, expense, refund, transfer and adjustment. Click a description to edit it."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={appHref(w.mode, "/transactions/import")}>
                <Upload aria-hidden />
                Import CSV
              </Link>
            </Button>
            {!model.empty && (
              <Button asChild variant="outline" size="sm">
                <a href={exportHref} download>
                  <Download aria-hidden />
                  Export{filtered ? " filtered" : ""}
                </a>
              </Button>
            )}
            <AddButton kind="transfer" label="Transfer" variant="outline" />
            <AddButton kind="transaction" label="Add transaction" variant="default" />
          </>
        }
      />

      {model.empty ? (
        <EmptyState
          icon={ReceiptText}
          title="No transactions yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <AddButton kind="transaction" label="Add transaction" variant="default" />
              <Button asChild variant="outline" size="sm">
                <Link href={appHref(w.mode, "/transactions/import")}>Import a bank statement</Link>
              </Button>
            </div>
          }
        >
          Record what you spend and receive, or import a CSV statement from your bank. Balances, budgets and reports are all built from
          these entries.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Money in"
              minor={totals.inMinor}
              currency={currency}
              locale={locale}
              tone="income"
              hint={`Income and refunds ${scope}`}
            />
            <Stat label="Money out" minor={totals.outMinor} currency={currency} locale={locale} hint={`Expenses ${scope}`} />
            <Stat
              label="Net"
              minor={totals.netMinor}
              currency={currency}
              locale={locale}
              tone="auto"
              hint={`${totals.count} ${totals.count === 1 ? "entry" : "entries"}${totals.pending ? `, ${totals.pending} pending` : ""}`}
              slip={{
                title: `Net ${scope}`,
                formula: "Income and refunds − expenses",
                lines: [
                  { op: "", label: "Income and refunds", minor: totals.inMinor },
                  { op: "−", label: "Expenses", minor: totals.outMinor },
                  { op: "=", label: "Net", minor: totals.netMinor },
                ],
                basis: [
                  "Posted entries only; pending ones are left out until they post.",
                  totals.movements
                    ? `${totals.movements} transfer or adjustment ${totals.movements === 1 ? "entry is" : "entries are"} listed but not counted: they move money without being income or spending.`
                    : "Transfers and adjustments are never counted as income or spending.",
                  "Amounts are in your base currency.",
                ],
              }}
            />
          </div>

          <TransactionFiltersBar
            filters={filters}
            accounts={accounts}
            expenseCategories={cats.expense}
            incomeCategories={cats.income}
            tags={model.tags}
            batches={batches}
          />

          {page.total === 0 ? (
            <EmptyState icon={ReceiptText} title="Nothing matches these filters">
              Try a wider date range or clear a filter.
            </EmptyState>
          ) : (
            <>
              <TransactionsTable
                rows={page.rows}
                filters={{ sort: filters.sort, dir: filters.dir }}
                categories={w.categories}
                natures={model.natures}
                transfers={model.transfers}
                accounts={accounts}
                currencies={Object.fromEntries(w.accounts.map((a) => [a.id, a.currency]))}
                categoryOptions={cats}
              />
              <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <p className="text-muted-foreground">
                  {(page.page - 1) * page.size + 1}–{Math.min(page.page * page.size, page.total)} of {page.total}
                </p>
                <div className="flex items-center gap-1">
                  <span className="mr-1 text-xs text-muted-foreground">Per page</span>
                  {PAGE_SIZES.map((s) => (
                    <Link
                      key={s}
                      href={pageHref(1, s)}
                      scroll={false}
                      aria-current={s === page.size ? "true" : undefined}
                      className={cn(
                        "rounded-md px-2 py-1 text-xs",
                        s === page.size ? "bg-muted font-semibold" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {s}
                    </Link>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <PageLink href={page.page > 1 ? pageHref(page.page - 1) : null} label="Previous page">
                    <ChevronLeft aria-hidden />
                  </PageLink>
                  <span className="text-muted-foreground">
                    Page {page.page} of {page.pages}
                  </span>
                  <PageLink href={page.page < page.pages ? pageHref(page.page + 1) : null} label="Next page">
                    <ChevronRight aria-hidden />
                  </PageLink>
                </div>
              </nav>
            </>
          )}
        </div>
      )}
    </>
  );
}

function PageLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (!href) {
    return (
      <Button size="icon-sm" variant="outline" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild size="icon-sm" variant="outline">
      <Link href={href} aria-label={label} scroll={false}>
        {children}
      </Link>
    </Button>
  );
}
