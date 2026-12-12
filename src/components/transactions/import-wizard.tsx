"use client";

import { AlertTriangle, CheckCircle2, Copy, FileUp, Loader2, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { importTransactionsAction } from "@/actions/import";
import { FieldShell, TextField } from "@/components/forms/form-kit";
import type { AccountOption } from "@/components/forms/picker-types";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAppHref } from "@/components/shared/use-app-href";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CsvError, MAX_CSV_ROWS, type ParsedCsv, parseCsv } from "@/lib/csv/csv";
import { guessMapping, IMPORT_DATE_FORMATS, type ImportMapping, type ImportRow, summariseImport, validateRows } from "@/lib/csv/import";
import { formatDate, type IsoDate } from "@/lib/finance/dates";
import { StatementError } from "@/lib/statement/errors";
import type { StatementSummary } from "@/lib/statement/normalise";
import { readStatement, STATEMENT_ACCEPT, type StatementKind } from "@/lib/statement/read-file";
import { cn } from "@/lib/utils";

export interface ExistingEntry {
  accountId: string;
  date: IsoDate;
  amountMinor: number;
  accountDeltaMinor: number;
  title: string;
  externalReference: string | null;
}

type Step = "file" | "map" | "review";
const STEPS: Array<{ id: Step; label: string }> = [
  { id: "file", label: "Choose file" },
  { id: "map", label: "Match columns" },
  { id: "review", label: "Review and import" },
];
const NONE = "none";

/**
 * Import a bank or card statement in three steps. The statement (CSV, Excel
 * or PDF, from any bank) is read in the browser and turned into a clean CSV
 * (src/lib/statement); only that CSV goes to the server on confirm, which
 * parses and checks every row again before writing.
 */
export function ImportWizard({
  accounts,
  categories,
  existing,
}: {
  accounts: AccountOption[];
  categories: Array<{ id: string; name: string; type: "expense" | "income"; isArchived: boolean }>;
  existing: ExistingEntry[];
}) {
  const prefs = useAppPrefs();
  const router = useRouter();
  const href = useAppHref();
  const active = accounts.filter((a) => a.isActive);

  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<{
    name: string;
    text: string;
    csv: ParsedCsv;
    kind: StatementKind;
    statement: StatementSummary | null;
  } | null>(null);
  /** A password-protected PDF waiting for its password. */
  const [lockedPdf, setLockedPdf] = useState<{ name: string; data: ArrayBuffer } | null>(null);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [accountId, setAccountId] = useState(active[0]?.id ?? "");
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [dupesIn, setDupesIn] = useState<Set<number>>(new Set());

  const account = accounts.find((a) => a.id === accountId);
  const { run, pending } = useServerAction(importTransactionsAction, {
    onSuccess: (data) => router.push(href(data ? `/transactions?batch=${data.batchId}` : "/transactions")),
  });

  const rows: ImportRow[] = useMemo(() => {
    if (!file || !mapping || !account) return [];
    return validateRows(file.csv.rows, {
      mapping,
      accountId,
      existing,
      accountNature: account.nature,
      categories,
      today: prefs.today,
    });
  }, [file, mapping, account, accountId, existing, categories, prefs.today]);

  const effective = rows.map((r) => ({
    ...r,
    include: r.errors.length === 0 && !excluded.has(r.line) && (r.duplicate === null || dupesIn.has(r.line)),
  }));
  const summary = summariseImport(effective);
  const mismatched = new Set(file?.statement?.balance.mismatchLines ?? []);

  const readFile = async (name: string, data: ArrayBuffer, pdfPassword?: string) => {
    setFileError(null);
    setReading(true);
    try {
      const result = await readStatement(name, data, { password: pdfPassword });
      const csv = parseCsv(result.csvText);
      if (csv.rows.length === 0) throw new CsvError("The file has a header row but no transactions.");
      setFile({ name, text: result.csvText, csv, kind: result.kind, statement: result.summary });
      setMapping(guessMapping(csv.headers, csv.rows));
      setExcluded(new Set());
      setDupesIn(new Set());
      setLockedPdf(null);
      setPassword("");
      setPasswordError(null);
    } catch (e) {
      setFile(null);
      if (e instanceof StatementError && (e.code === "password-required" || e.code === "password-wrong")) {
        setLockedPdf({ name, data });
        setPasswordError(e.code === "password-wrong" ? e.message : null);
      } else {
        setLockedPdf(null);
        setFileError(e instanceof StatementError || e instanceof CsvError ? e.message : "This file couldn't be read.");
      }
    } finally {
      setReading(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    setFileError(null);
    setLockedPdf(null);
    setPassword("");
    setPasswordError(null);
    if (!f) return;
    await readFile(f.name, await f.arrayBuffer());
  };

  const confirm = () => {
    if (!file || !mapping) return;
    void run({
      accountId,
      filename: file.name,
      csv: file.text,
      mapping,
      excludedLines: [...excluded],
      includedDuplicateLines: [...dupesIn],
    });
  };

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const mappingProblem = !mapping
    ? null
    : mapping.date === null
      ? "Choose which column holds the date."
      : mapping.amountMode === "signed" && mapping.amount === null
        ? "Choose which column holds the amount."
        : mapping.amountMode === "split" && (mapping.debit === null || mapping.credit === null)
          ? "Choose both the money-out and money-in columns."
          : null;

  return (
    <section aria-labelledby="import-title" className="rounded-lg border bg-card">
      <header className="border-b px-5 py-4">
        <h2 id="import-title" className="text-[15px] font-semibold">
          Import a statement
        </h2>
        <ol className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={s.id === step ? "step" : undefined}
              className={cn("flex items-center gap-2", i > stepIndex ? "text-muted-foreground" : "font-medium")}
            >
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full border text-[11px]",
                  i < stepIndex && "border-income bg-income text-white",
                  i === stepIndex && "border-primary",
                )}
              >
                {i < stepIndex ? "✓" : i + 1}
              </span>
              {s.label}
            </li>
          ))}
        </ol>
      </header>

      <div className="p-5">
        {step === "file" && (
          <div className="grid gap-5 md:grid-cols-2">
            <FieldShell label="Account the statement is for">
              {({ id }) => (
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger id={id} className="h-10! w-full bg-card">
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectContent>
                    {active.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FieldShell>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="csv-file" className="text-[13px] font-medium">
                Statement file
              </label>
              <label
                htmlFor="csv-file"
                className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center text-sm focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted/50"
              >
                {reading ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                ) : (
                  <FileUp className="size-5 text-muted-foreground" aria-hidden />
                )}
                <span className="font-medium">
                  {reading ? "Reading your statement…" : file ? file.name : (lockedPdf?.name ?? "Choose your statement")}
                </span>
                <span className="text-xs text-muted-foreground">
                  {file
                    ? `${file.csv.rows.length} rows, ${file.csv.headers.length} columns`
                    : `CSV, Excel or PDF from any bank · up to 10 MB and ${MAX_CSV_ROWS.toLocaleString(prefs.locale)} rows`}
                </span>
                <input
                  id="csv-file"
                  type="file"
                  accept={STATEMENT_ACCEPT}
                  className="sr-only"
                  disabled={reading}
                  onChange={(e) => {
                    void onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {file?.statement && <StatementNote summary={file.statement} dateFormat={prefs.dateFormat} />}
              {file && !file.statement && (
                <p className="text-xs text-muted-foreground">
                  No bank statement layout was recognised, so match the columns yourself in the next step.
                </p>
              )}
              {lockedPdf && (
                <form
                  className="mt-1 flex flex-col gap-2 rounded-lg border p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (password) void readFile(lockedPdf.name, lockedPdf.data, password);
                  }}
                >
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <LockKeyhole className="size-4" aria-hidden />
                    This PDF is password-protected
                  </p>
                  <TextField
                    label="PDF password"
                    type="password"
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={passwordError ?? undefined}
                    hint="Most banks use your date of birth or customer ID. Check the email the statement came with."
                  />
                  <div>
                    <Button type="submit" size="sm" disabled={!password || reading}>
                      {reading && <Loader2 className="animate-spin" aria-hidden />}
                      Open PDF
                    </Button>
                  </div>
                </form>
              )}
              {fileError && (
                <p role="alert" className="text-sm text-destructive">
                  {fileError}
                </p>
              )}
            </div>
            <div className="flex justify-end md:col-span-2">
              <Button onClick={() => setStep("map")} disabled={!file || !accountId}>
                Next: match columns
              </Button>
            </div>
          </div>
        )}

        {step === "map" && file && mapping && (
          <div className="flex flex-col gap-5">
            <p className="text-sm text-muted-foreground">
              FinSight guessed which column is which from the headers. Check each one against the sample rows below.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <ColumnSelect
                label="Date"
                headers={file.csv.headers}
                value={mapping.date}
                onChange={(v) => setMapping({ ...mapping, date: v })}
              />
              <FieldShell label="Date format">
                {({ id }) => (
                  <Select
                    value={mapping.dateFormat}
                    onValueChange={(v) => setMapping({ ...mapping, dateFormat: v as ImportMapping["dateFormat"] })}
                  >
                    <SelectTrigger id={id} className="h-10! w-full bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IMPORT_DATE_FORMATS.map((f) => (
                        <SelectItem key={f} value={f}>
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FieldShell>
              <ColumnSelect
                label="Description"
                headers={file.csv.headers}
                value={mapping.description}
                onChange={(v) => setMapping({ ...mapping, description: v })}
                optional
              />
              <FieldShell label="Amounts are in">
                {({ id }) => (
                  <Select
                    value={mapping.amountMode}
                    onValueChange={(v) => setMapping({ ...mapping, amountMode: v as ImportMapping["amountMode"] })}
                  >
                    <SelectTrigger id={id} className="h-10! w-full bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="signed">One column, plus and minus</SelectItem>
                      <SelectItem value="split">Separate money-out and money-in columns</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FieldShell>
              {mapping.amountMode === "signed" ? (
                <>
                  <ColumnSelect
                    label="Amount"
                    headers={file.csv.headers}
                    value={mapping.amount}
                    onChange={(v) => setMapping({ ...mapping, amount: v })}
                  />
                  <FieldShell label="Money out is shown as">
                    {({ id }) => (
                      <Select
                        value={mapping.outflowSign}
                        onValueChange={(v) => setMapping({ ...mapping, outflowSign: v as ImportMapping["outflowSign"] })}
                      >
                        <SelectTrigger id={id} className="h-10! w-full bg-card">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="negative">Negative (−500)</SelectItem>
                          <SelectItem value="positive">Positive (card statements)</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </FieldShell>
                </>
              ) : (
                <>
                  <ColumnSelect
                    label="Money out (debit)"
                    headers={file.csv.headers}
                    value={mapping.debit}
                    onChange={(v) => setMapping({ ...mapping, debit: v })}
                  />
                  <ColumnSelect
                    label="Money in (credit)"
                    headers={file.csv.headers}
                    value={mapping.credit}
                    onChange={(v) => setMapping({ ...mapping, credit: v })}
                  />
                </>
              )}
              <ColumnSelect
                label="Reference"
                headers={file.csv.headers}
                value={mapping.reference}
                onChange={(v) => setMapping({ ...mapping, reference: v })}
                optional
              />
              <ColumnSelect
                label="Category"
                headers={file.csv.headers}
                value={mapping.category}
                onChange={(v) => setMapping({ ...mapping, category: v })}
                optional
                hint="Matched to your categories by name"
              />
            </div>

            <div>
              <h3 className="mb-2 text-sm font-medium">First rows of {file.name}</h3>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {file.csv.headers.map((h, i) => (
                      <TableHead key={`${h}-${i}`}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {file.csv.rows.slice(0, 5).map((r, i) => (
                    <TableRow key={i}>
                      {file.csv.headers.map((_, j) => (
                        <TableCell key={j} className="max-w-48 truncate text-xs">
                          {r[j]}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {mappingProblem && (
              <p role="alert" className="text-sm text-destructive">
                {mappingProblem}
              </p>
            )}
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep("file")}>
                Back
              </Button>
              <Button onClick={() => setStep("review")} disabled={mappingProblem !== null}>
                Next: review rows
              </Button>
            </div>
          </div>
        )}

        {step === "review" && file && mapping && (
          <div className="flex flex-col gap-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-4">
              <Fact label="Ready to import" value={`${summary.selected} of ${summary.total}`} />
              <Fact label="With errors (skipped)" value={String(summary.invalid)} tone={summary.invalid ? "warning" : undefined} />
              <Fact label="Possible duplicates" value={String(summary.duplicates)} tone={summary.duplicates ? "warning" : undefined} />
              <div className="rounded-lg bg-muted/60 p-3">
                <dt className="text-xs text-muted-foreground">Selected rows</dt>
                <dd className="mt-1 font-semibold">
                  <Money minor={summary.inflowMinor} currency={prefs.currency} locale={prefs.locale} tone="income" /> in ·{" "}
                  <Money minor={summary.outflowMinor} currency={prefs.currency} locale={prefs.locale} /> out
                </dd>
              </div>
            </dl>
            {file.statement?.balance.status === "mismatch" && (
              <p role="status" className="flex items-start gap-1.5 rounded-lg bg-warning-soft/60 p-3 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <span>
                  The running balance doesn&apos;t follow on {balanceLines(file.statement.balance.mismatchLines)}. The amount on
                  {file.statement.balance.mismatchLines.length === 1 ? " that row" : " those rows"} may have been misread: check it against
                  your statement before importing.
                </span>
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Duplicates are rows with the same date, amount, direction and description (or reference) as one already in{" "}
              {account?.name ?? "the account"} or earlier in this file. They are left out unless you tick them. Rows with errors can&apos;t
              be imported: fix the column matching or the file.
            </p>

            <div className="max-h-[28rem] overflow-y-auto rounded-lg border px-3">
              <Table>
                <TableHeader className="sticky top-0 bg-card">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-8">
                      <span className="sr-only">Import</span>
                    </TableHead>
                    <TableHead>Line</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead numeric>Amount</TableHead>
                    <TableHead>Check</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {effective.map((r) => {
                    const invalid = r.errors.length > 0;
                    const balanceOff = mismatched.has(r.line);
                    return (
                      <TableRow key={r.line} className={cn(invalid && "bg-expense-soft/40")}>
                        <TableCell>
                          <Checkbox
                            checked={r.include}
                            disabled={invalid}
                            aria-label={`Import line ${r.line}`}
                            onCheckedChange={(on) => {
                              const want = on === true;
                              if (r.duplicate !== null) {
                                setDupesIn((s) => toggleSet(s, r.line, want));
                                if (want) setExcluded((s) => toggleSet(s, r.line, false));
                              } else {
                                setExcluded((s) => toggleSet(s, r.line, !want));
                              }
                            }}
                          />
                        </TableCell>
                        <TableCell className="text-muted-foreground">{r.line}</TableCell>
                        <TableCell className="whitespace-nowrap">{r.date ? formatDate(r.date, prefs.dateFormat) : "—"}</TableCell>
                        <TableCell className="max-w-64 truncate">{r.title}</TableCell>
                        <TableCell className="capitalize">{r.type}</TableCell>
                        <TableCell numeric>
                          <Money
                            minor={r.type === "expense" ? -r.amountMinor : r.amountMinor}
                            currency={prefs.currency}
                            locale={prefs.locale}
                            signDisplay="always"
                          />
                        </TableCell>
                        <TableCell>
                          {invalid ? (
                            <span className="flex items-start gap-1 text-xs text-expense">
                              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                              {r.errors.join("; ")}
                            </span>
                          ) : r.duplicate ? (
                            <StatusBadge tone="warning" icon={false}>
                              <Copy className="size-3" aria-hidden />
                              {r.duplicate === "already-recorded" ? "Already recorded" : "Repeated in file"}
                            </StatusBadge>
                          ) : balanceOff ? (
                            <StatusBadge tone="warning">Balance doesn&apos;t follow</StatusBadge>
                          ) : (
                            <StatusBadge tone="positive">OK</StatusBadge>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setStep("map")}>
                Back
              </Button>
              <Button onClick={confirm} disabled={pending || summary.selected === 0}>
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                Import {summary.selected} {summary.selected === 1 ? "row" : "rows"} into {account?.name}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function balanceLines(lines: readonly number[]): string {
  const shown = lines.slice(0, 5).join(", ");
  const more = lines.length > 5 ? ` and ${lines.length - 5} more` : "";
  return `${lines.length === 1 ? "line" : "lines"} ${shown}${more}`;
}

/** One line on what was found: how many transactions, the dates, and whether the balances add up. */
function StatementNote({ summary, dateFormat }: { summary: StatementSummary; dateFormat: Parameters<typeof formatDate>[1] }) {
  const range = summary.from && summary.to ? ` from ${formatDate(summary.from, dateFormat)} to ${formatDate(summary.to, dateFormat)}` : "";
  const balance =
    summary.balance.status === "ok"
      ? "balances check out"
      : summary.balance.status === "mismatch"
        ? `${summary.balance.mismatchLines.length} ${summary.balance.mismatchLines.length === 1 ? "row needs" : "rows need"} a check`
        : "no running balance to check";
  const Icon = summary.balance.status === "mismatch" ? AlertTriangle : CheckCircle2;
  return (
    <p role="status" className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Icon className={cn("mt-px size-3.5 shrink-0", summary.balance.status === "mismatch" ? "text-warning" : "text-income")} aria-hidden />
      <span>
        Found {summary.transactions.toLocaleString("en-IN")} {summary.transactions === 1 ? "transaction" : "transactions"}
        {range} · {balance}
      </span>
    </p>
  );
}

function toggleSet(s: Set<number>, value: number, on: boolean): Set<number> {
  const next = new Set(s);
  if (on) next.add(value);
  else next.delete(value);
  return next;
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div className="rounded-lg bg-muted/60 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-1 text-lg font-semibold", tone === "warning" && "text-warning")}>{value}</dd>
    </div>
  );
}

function ColumnSelect({
  label,
  headers,
  value,
  onChange,
  optional,
  hint,
}: {
  label: string;
  headers: string[];
  value: number | null;
  onChange: (value: number | null) => void;
  optional?: boolean;
  hint?: string;
}) {
  return (
    <FieldShell label={label} optional={optional} hint={hint}>
      {({ id }) => (
        <Select value={value === null ? NONE : String(value)} onValueChange={(v) => onChange(v === NONE ? null : Number(v))}>
          <SelectTrigger id={id} className="h-10! w-full bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{optional ? "Not in this file" : "Choose a column"}</SelectItem>
            {headers.map((h, i) => (
              <SelectItem key={`${h}-${i}`} value={String(i)}>
                {h}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FieldShell>
  );
}
