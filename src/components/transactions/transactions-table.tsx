"use client";

import { ArrowDown, ArrowLeftRight, ArrowUp, ArrowUpDown, CheckCircle2, Clock, MoreHorizontal, Pencil, Tags, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { deleteTransactionsAction, recategoriseAction, setTransactionStatusAction } from "@/actions/transactions";
import type { AccountOption, CategoryOptions } from "@/components/forms/picker-types";
import { TransactionForm } from "@/components/forms/transaction-form";
import { TransferForm } from "@/components/forms/transfer-form";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { useServerAction } from "@/components/shared/use-server-action";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Category, Transaction } from "@/lib/data/rows";
import { formatDate } from "@/lib/finance/dates";
import type { TransactionFilters } from "@/lib/transactions/query";
import { ENTRY_TYPE_LABELS } from "@/lib/validation/ledger";
import { cn } from "@/lib/utils";
import { flowEffect, transactionInitial, type TransferInitial } from "@/lib/views/transactions";

type Editing = { kind: "transaction"; row: Transaction } | { kind: "transfer"; initial: TransferInitial } | null;

/**
 * The ledger table: one page of filtered transactions with bulk selection
 * (delete, post, mark pending, recategorise) and per-row edit and delete.
 */
export function TransactionsTable({
  rows,
  filters,
  categories,
  natures,
  transfers,
  accounts,
  currencies,
  categoryOptions,
}: {
  rows: Transaction[];
  filters: Pick<TransactionFilters, "sort" | "dir">;
  categories: Category[];
  natures: Record<string, "asset" | "liability">;
  transfers: Record<string, TransferInitial>;
  accounts: AccountOption[];
  /** Each account's currency, so amounts show the right symbol. */
  currencies?: Record<string, string>;
  categoryOptions: CategoryOptions;
}) {
  const prefs = useAppPrefs();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Editing>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const clear = () => setSelected(new Set());

  const remove = useServerAction(deleteTransactionsAction, { onSuccess: clear });
  const status = useServerAction(setTransactionStatusAction, { onSuccess: clear });
  const recategorise = useServerAction(recategoriseAction, { onSuccess: clear });
  const busy = remove.pending || status.pending || recategorise.pending;

  const byId = new Map(categories.map((c) => [c.id, c]));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const ids = [...selected];

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const openEdit = (t: Transaction) => {
    if (t.type === "transfer") {
      const pair = t.transferGroupId ? transfers[t.transferGroupId] : undefined;
      if (pair) setEditing({ kind: "transfer", initial: pair });
      return;
    }
    setEditing({ kind: "transaction", row: t });
  };

  const categoryLabel = (t: Transaction) => {
    if (t.type === "transfer" || t.type === "adjustment") return ENTRY_TYPE_LABELS[t.type];
    const c = t.categoryId ? byId.get(t.categoryId) : undefined;
    if (!c) return "Uncategorised";
    const parent = c.parentId ? byId.get(c.parentId) : undefined;
    return parent ? `${parent.name} · ${c.name}` : c.name;
  };

  return (
    <div className="flex flex-col gap-2">
      {selected.size > 0 && (
        <div
          role="toolbar"
          aria-label="Bulk actions"
          className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2"
        >
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void status.run(ids, "posted")}>
            <CheckCircle2 aria-hidden />
            Mark posted
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void status.run(ids, "pending")}>
            <Clock aria-hidden />
            Mark pending
          </Button>
          <Select value="" onValueChange={(v) => void recategorise.run(ids, v)} disabled={busy}>
            <SelectTrigger size="sm" className="h-8 bg-card" aria-label="Change category of selected">
              <Tags className="size-4" aria-hidden />
              <SelectValue placeholder="Change category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Uncategorised</SelectItem>
              {(["expense", "income"] as const).map((type) => (
                <SelectGroup key={type}>
                  <SelectSeparator />
                  <SelectLabel>{type === "expense" ? "Spending" : "Income"}</SelectLabel>
                  {categoryOptions[type].flatMap((g) => [
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>,
                    ...g.children.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="pl-6">
                        {c.name}
                      </SelectItem>
                    )),
                  ])}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmDelete(ids)} className="text-expense">
            <Trash2 aria-hidden />
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={clear} className="ml-auto">
            Clear selection
          </Button>
        </div>
      )}

      <div className="rounded-lg border bg-card px-4">
        <Table>
          <caption className="sr-only">Transactions, {rows.length} on this page</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-8">
                <Checkbox
                  checked={allOnPage ? true : selected.size > 0 ? "indeterminate" : false}
                  onCheckedChange={(on) => setSelected(on ? new Set(rows.map((r) => r.id)) : new Set())}
                  aria-label="Select every transaction on this page"
                />
              </TableHead>
              <SortHead field="date" label="Date" filters={filters} className="hidden sm:table-cell" />
              <SortHead field="title" label="Description" filters={filters} />
              <TableHead className="hidden md:table-cell">Category</TableHead>
              <TableHead className="hidden lg:table-cell">Account</TableHead>
              <SortHead field="amount" label="Amount" filters={filters} numeric />
              <TableHead className="w-8">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => {
              const effect = flowEffect(t, natures[t.accountId]);
              const isSel = selected.has(t.id);
              return (
                <TableRow key={t.id} data-state={isSel ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox checked={isSel} onCheckedChange={(on) => toggle(t.id, on === true)} aria-label={`Select ${t.title}`} />
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                    {formatDate(t.date, prefs.dateFormat)}
                  </TableCell>
                  <TableCell className="max-w-0 sm:max-w-72">
                    <button
                      type="button"
                      onClick={() => openEdit(t)}
                      className="line-clamp-2 max-w-full text-left font-medium break-words hover:underline sm:block sm:truncate"
                    >
                      {t.type === "transfer" && (
                        <ArrowLeftRight className="mr-1 inline size-3.5 text-muted-foreground" aria-label="Transfer" />
                      )}
                      {t.title}
                    </button>
                    {/* Phones: the passbook line — date · category — under the narration. */}
                    <span className="block truncate text-xs text-muted-foreground sm:hidden">
                      <span className="tabular">{formatDate(t.date, prefs.dateFormat)}</span> · {categoryLabel(t)}
                    </span>
                    <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                      <span className="hidden sm:inline md:hidden">{categoryLabel(t)}</span>
                      {t.status === "pending" && <StatusBadge tone="info">Pending</StatusBadge>}
                      {t.source === "import" && <span>Imported</span>}
                      {t.source === "recurring" && <span>Scheduled payment</span>}
                      {t.tags.map((tag) => (
                        <span key={tag} className="rounded bg-muted px-1">
                          #{tag}
                        </span>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{categoryLabel(t)}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {accountName.get(t.accountId) ?? "Archived account"}
                  </TableCell>
                  <TableCell numeric className={cn("font-semibold", t.status === "pending" && "text-muted-foreground")}>
                    <Money
                      minor={effect}
                      currency={currencies?.[t.accountId] ?? prefs.currency}
                      locale={prefs.locale}
                      signDisplay="always"
                      tone={effect > 0 && t.type !== "transfer" ? "income" : "default"}
                    />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${t.title}`}>
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => openEdit(t)}
                          disabled={t.type === "transfer" && !(t.transferGroupId && transfers[t.transferGroupId])}
                        >
                          <Pencil aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void status.run([t.id], t.status === "posted" ? "pending" : "posted")}>
                          {t.status === "posted" ? <Clock aria-hidden /> : <CheckCircle2 aria-hidden />}
                          {t.status === "posted" ? "Mark pending" : "Mark posted"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete([t.id])}>
                          <Trash2 aria-hidden />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {editing?.kind === "transfer" ? "Edit transfer" : "Edit transaction"}
            </DialogTitle>
            <DialogDescription>
              {editing?.kind === "transfer"
                ? "Both sides of the transfer change together."
                : "Balances, budgets and reports update as soon as you save."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {editing?.kind === "transaction" && (
              <TransactionForm
                accounts={accounts}
                categories={categoryOptions}
                initial={transactionInitial(editing.row, natures[editing.row.accountId])}
                onSaved={() => setEditing(null)}
              />
            )}
            {editing?.kind === "transfer" && (
              <TransferForm accounts={accounts} initial={editing.initial} onSaved={() => setEditing(null)} />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete !== null} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {confirmDelete?.length === 1 ? "this transaction" : `${confirmDelete?.length ?? 0} transactions`}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Balances, budgets and reports are recalculated without {confirmDelete?.length === 1 ? "it" : "them"}. Deleting one side of a
              transfer removes both sides.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDelete) void remove.run(confirmDelete);
                setConfirmDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SortHead({
  field,
  label,
  filters,
  numeric,
  className,
}: {
  field: TransactionFilters["sort"];
  label: string;
  filters: Pick<TransactionFilters, "sort" | "dir">;
  numeric?: boolean;
  className?: string;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = filters.sort === field;
  const nextDir = current && filters.dir === "desc" ? "asc" : "desc";
  const next = new URLSearchParams(params.toString());
  next.delete("page");
  if (field === "date") next.delete("sort");
  else next.set("sort", field);
  if (nextDir === "desc") next.delete("dir");
  else next.set("dir", nextDir);
  const qs = next.toString();
  const Icon = !current ? ArrowUpDown : filters.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead numeric={numeric} className={className} aria-sort={current ? (filters.dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link
        href={qs ? `${pathname}?${qs}` : pathname}
        scroll={false}
        className={cn("inline-flex items-center gap-1 hover:text-foreground", current && "text-foreground")}
      >
        {label}
        <Icon className="size-3.5" aria-hidden />
      </Link>
    </TableHead>
  );
}
