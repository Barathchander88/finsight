"use client";

import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteBudgetAction } from "@/actions/budgets";
import type { CategoryGroupOption } from "@/components/forms/picker-types";
import { useAppPrefs } from "@/components/layout/app-prefs";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Budget } from "@/lib/data/rows";
import { startOfMonth } from "@/lib/finance/dates";
import { toDecimalString } from "@/lib/finance/money";
import type { BudgetFormInput } from "@/lib/validation/budgets";
import { BudgetForm } from "./budget-form";

function BudgetDialog({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">{title}</DialogTitle>
          <DialogDescription>Spending is counted from your posted expenses minus refunds in the categories it covers.</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** "Add budget", optionally prefilled for one category. */
export function AddBudgetButton({
  categories,
  categoryId,
  name,
  label = "Add budget",
  variant = "default",
}: {
  categories: readonly CategoryGroupOption[];
  categoryId?: string;
  name?: string;
  label?: string;
  variant?: "default" | "outline" | "ghost";
}) {
  const prefs = useAppPrefs();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {label}
      </Button>
      <BudgetDialog open={open} onOpenChange={setOpen} title={name ? `Budget for ${name}` : "Add a budget"}>
        <BudgetForm
          categories={categories}
          defaults={{ startDate: startOfMonth(prefs.today), ...(categoryId ? { categoryId, name: name ?? "" } : {}) }}
          onSaved={() => setOpen(false)}
        />
      </BudgetDialog>
    </>
  );
}

export function budgetFormValues(b: Budget, currency: string): BudgetFormInput {
  return {
    name: b.name,
    categoryId: b.categoryId ?? "none",
    amount: toDecimalString(b.amountMinor, currency),
    period: b.period,
    startDate: b.startDate,
    endDate: b.endDate ?? "",
    rollover: b.rollover,
    alertThreshold: String(b.alertThresholdPercent),
  };
}

export function BudgetActions({ budget, categories }: { budget: Budget; categories: readonly CategoryGroupOption[] }) {
  const prefs = useAppPrefs();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  const remove = useServerAction(deleteBudgetAction, { onSuccess: () => setOpen(null) });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${budget.name}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen("edit")}>
            <Pencil aria-hidden />
            Edit budget
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setOpen("delete")}>
            <Trash2 aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <BudgetDialog open={open === "edit"} onOpenChange={(o) => setOpen(o ? "edit" : null)} title={`Edit ${budget.name}`}>
        <BudgetForm
          categories={categories}
          initial={{ id: budget.id, values: budgetFormValues(budget, prefs.currency) }}
          onSaved={() => setOpen(null)}
        />
      </BudgetDialog>
      <AlertDialog open={open === "delete"} onOpenChange={(o) => setOpen(o ? "delete" : null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the {budget.name} budget?</AlertDialogTitle>
            <AlertDialogDescription>
              Only the budget goes. Your transactions and categories stay exactly as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.pending}
              onClick={(e) => {
                e.preventDefault();
                void remove.run(budget.id);
              }}
            >
              Delete budget
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
