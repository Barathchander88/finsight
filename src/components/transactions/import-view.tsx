import { ArrowLeft, Landmark } from "lucide-react";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/shared/panel";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ImportBatch } from "@/lib/data/rows";
import { formatDate, toIsoDate } from "@/lib/finance/dates";
import { accountOptions } from "@/lib/workspace/prefs";
import { appHref, type Workspace } from "@/lib/workspace/types";
import { ImportWizard } from "./import-wizard";
import { UndoImportButton } from "./undo-import-button";
import { addMonths } from "@/lib/finance/dates";

const STATUS: Record<ImportBatch["status"], { label: string; tone: StatusTone }> = {
  previewing: { label: "Not finished", tone: "muted" },
  importing: { label: "Importing", tone: "info" },
  completed: { label: "Imported", tone: "positive" },
  failed: { label: "Failed", tone: "negative" },
  cancelled: { label: "Undone", tone: "muted" },
};

export function ImportView({ workspace: w }: { workspace: Workspace }) {
  const { dateFormat } = w.settings;
  const accounts = accountOptions(w);
  // The browser preview checks duplicates against the last 18 months only, to
  // keep the page light; the server re-checks every row against the whole ledger.
  const since = addMonths(w.settings.today, -18);
  const existing = w.transactions
    .filter((t) => !t.deleted && t.date >= since)
    .map((t) => ({
      accountId: t.accountId,
      date: t.date,
      amountMinor: t.amountMinor,
      accountDeltaMinor: t.accountDeltaMinor,
      title: t.title,
      externalReference: t.externalReference,
    }));
  const categories = w.categories.map((c) => ({ id: c.id, name: c.name, type: c.type, isArchived: c.isArchived }));

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2 text-muted-foreground">
        <Link href={appHref(w.mode, "/transactions")}>
          <ArrowLeft aria-hidden />
          Transactions
        </Link>
      </Button>
      <PageHeader
        title="Import a bank statement"
        description="Upload the statement exactly as your bank or card gives it: CSV, Excel or PDF. It is read on this device, you check every row before anything is saved, and you can undo an import in one step."
      />

      <div className="flex flex-col gap-6">
        {accounts.length === 0 ? (
          <EmptyState icon={Landmark} title="Add an account first">
            Imported transactions belong to an account. Add the bank account or card the statement is from, then come back.
          </EmptyState>
        ) : (
          <ImportWizard accounts={accounts} categories={categories} existing={existing} />
        )}

        <Panel title="Past imports" description="Undo removes every transaction an import added" bodyClassName="px-0 pb-1">
          {w.importBatches.length === 0 ? (
            <p className="px-5 pb-4 text-sm text-muted-foreground">No imports yet.</p>
          ) : (
            <ul className="divide-y divide-rule border-t border-rule">
              {w.importBatches.map((b) => {
                const s = STATUS[b.status];
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      {b.status === "completed" ? (
                        <Link
                          href={appHref(w.mode, `/transactions?batch=${b.id}`)}
                          className="truncate text-sm font-semibold hover:underline"
                        >
                          {b.filename}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-semibold">{b.filename}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {formatDate(toIsoDate(b.createdAt.slice(0, 10)), dateFormat)} · {b.successfulRows} added of {b.totalRows}
                        {b.rejectedRows ? ` · ${b.rejectedRows} with errors` : ""}
                        {b.duplicateRows ? ` · ${b.duplicateRows} ${b.duplicateRows === 1 ? "duplicate" : "duplicates"} left out` : ""}
                      </p>
                    </div>
                    <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
                    {b.status === "completed" && <UndoImportButton batchId={b.id} filename={b.filename} rows={b.successfulRows} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
