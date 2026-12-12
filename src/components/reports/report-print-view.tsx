import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { buildReport } from "@/lib/reports/build";
import {
  compareFromParams,
  periodParams,
  reportPeriodFromParams,
  reportQuery,
  reportTypeFromParams,
  type SearchParams,
} from "@/lib/views/reports";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { PrintButton } from "./report-actions";
import { rangeText, ReportDocumentView } from "./report-document";
import { generatedText } from "./reports-view";

/*
 * The print page sits inside the app shell, so print styles hide everything
 * except the report itself. Scoped to this page by the .report-print class.
 */
const PRINT_CSS = `
@media print {
  @page { size: A4; margin: 14mm; }
  body * { visibility: hidden !important; }
  .report-print, .report-print * { visibility: visible !important; }
  .report-print { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 0 !important; }
  .report-print .no-print { display: none !important; }
  .report-print .report-section, .report-print dl > div { box-shadow: none !important; break-inside: avoid; }
  .report-print { color: #000; }
}
`;

export function ReportPrintView({
  workspace: w,
  params,
  generatedAt,
}: {
  workspace: Workspace;
  params: SearchParams;
  generatedAt: string;
}) {
  const { currency, locale, dateFormat, today, timezone } = w.settings;
  const type = reportTypeFromParams(params);
  const compare = compareFromParams(params);
  const period = reportPeriodFromParams(params, today, w.settings);
  const doc = buildReport(w, type, period, generatedAt);
  const backHref = appHref(w.mode, `/reports?${reportQuery({ type, period: periodParams(params), compare })}`);

  return (
    <article className="report-print mx-auto max-w-4xl">
      <style>{PRINT_CSS}</style>
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={backHref}>
            <ArrowLeft aria-hidden />
            Back to reports
          </Link>
        </Button>
        <p className="text-sm text-muted-foreground">Choose &ldquo;Save as PDF&rdquo; in the print dialog to keep a copy.</p>
        <PrintButton />
      </div>
      <header className="mb-6 border-b border-rule pb-4">
        <p className="text-sm font-medium text-muted-foreground">FinSight{w.user.name ? ` · prepared for ${w.user.name}` : ""}</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-[-0.015em]">{doc.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{doc.description}</p>
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Period</dt>
            <dd>{rangeText(doc.period, dateFormat)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Compared with</dt>
            <dd>{compare ? rangeText(doc.comparison, dateFormat) : "Not compared"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Generated</dt>
            <dd>
              {generatedText(doc.generatedAt, timezone, locale)} · {currency}
            </dd>
          </div>
        </dl>
      </header>
      <ReportDocumentView doc={doc} format={{ currency, locale, dateFormat }} compare={compare} print />
    </article>
  );
}
