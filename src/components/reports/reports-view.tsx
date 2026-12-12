import { FileBarChart2 } from "lucide-react";
import { AddButton } from "@/components/dashboard/add-button";
import { PageHeader } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { buildReport } from "@/lib/reports/build";
import {
  activeShortcut,
  compareFromParams,
  periodParams,
  reportPeriodFromParams,
  reportPeriodShortcuts,
  reportQuery,
  reportTypeFromParams,
  type SearchParams,
} from "@/lib/views/reports";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { ReportActions } from "./report-actions";
import { ReportControls } from "./report-controls";
import { rangeText, ReportDocumentView } from "./report-document";

/** When a report was generated, in the user's own timezone. */
export function generatedText(iso: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(iso));
}

export function ReportsView({ workspace: w, params, generatedAt }: { workspace: Workspace; params: SearchParams; generatedAt: string }) {
  const { currency, locale, dateFormat, today, fiscalYearStartMonth, timezone } = w.settings;
  const type = reportTypeFromParams(params);
  const compare = compareFromParams(params);
  const period = reportPeriodFromParams(params, today, w.settings);
  const shortcuts = reportPeriodShortcuts(today, fiscalYearStartMonth);
  const doc = buildReport(w, type, period, generatedAt);
  const pp = periodParams(params);
  const printHref = appHref(w.mode, `/reports/print?${reportQuery({ type, period: pp, compare })}`);
  const empty = w.transactions.length === 0 && w.accounts.length === 0;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Statements and breakdowns from your recorded transactions. Every figure states its period and how it was worked out."
        actions={empty ? undefined : <ReportActions doc={doc} printHref={printHref} />}
      />
      {empty ? (
        <EmptyState
          icon={FileBarChart2}
          title="Nothing to report yet"
          action={<AddButton kind="account" label="Add an account" variant="default" />}
        >
          Reports are built from your accounts and transactions. Add an account and a few entries, then come back.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <ReportControls
            type={type}
            shortcuts={shortcuts}
            active={activeShortcut(period, shortcuts)}
            period={pp}
            range={{ start: period.start, end: period.end }}
            compare={compare}
            today={today}
          />
          <header>
            <h2 className="font-heading text-2xl font-semibold tracking-[-0.01em]">{doc.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {rangeText(doc.period, dateFormat)}
              {compare ? ` · compared with ${doc.comparison.label}` : ""} · generated {generatedText(doc.generatedAt, timezone, locale)}
            </p>
          </header>
          <ReportDocumentView doc={doc} format={{ currency, locale, dateFormat }} compare={compare} />
        </div>
      )}
    </>
  );
}
