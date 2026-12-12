"use client";

import { ArrowLeftRight, Banknote, CalendarClock, Landmark, PiggyBank, Plus, Receipt, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { AccountForm } from "@/components/forms/account-form";
import { CommitmentForm } from "@/components/forms/commitment-form";
import { GoalForm } from "@/components/forms/goal-form";
import { IncomeForm } from "@/components/forms/income-form";
import type { AccountOption, CategoryOptions } from "@/components/forms/picker-types";
import { TransactionForm } from "@/components/forms/transaction-form";
import { TransferForm } from "@/components/forms/transfer-form";
import { useAppHref } from "@/components/shared/use-app-href";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QUICK_ADD_EVENT, QUICK_ADD_KINDS, type QuickAddKind } from "./quick-add-events";

const ICONS: Record<QuickAddKind, typeof Plus> = {
  transaction: Receipt,
  transfer: ArrowLeftRight,
  account: Landmark,
  income: Banknote,
  commitment: CalendarClock,
  goal: PiggyBank,
};

/** "Quick add" menu + dialogs. Listens for requests from search and the mobile bar. */
export function QuickAdd({ accounts, categories }: { accounts: readonly AccountOption[]; categories: CategoryOptions }) {
  const [kind, setKind] = useState<QuickAddKind | null>(null);
  const router = useRouter();
  const toHref = useAppHref();

  useEffect(() => {
    const onRequest = (event: Event) => setKind((event as CustomEvent<QuickAddKind>).detail);
    window.addEventListener(QUICK_ADD_EVENT, onRequest);
    return () => window.removeEventListener(QUICK_ADD_EVENT, onRequest);
  }, []);

  const meta = QUICK_ADD_KINDS.find((k) => k.id === kind);
  const done = () => {
    setKind(null);
    router.refresh();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button className="h-9 gap-1.5 px-3" aria-label="Quick add">
            <Plus className="size-4" aria-hidden />
            <span className="hidden sm:inline">Quick add</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Add to your records</DropdownMenuLabel>
          <DropdownMenuItem asChild className="items-start gap-3 py-2">
            <Link href={toHref("/spend")}>
              <Zap className="mt-0.5" aria-hidden />
              <span className="flex flex-col">
                <span className="font-medium">Spend screen</span>
                <span className="text-xs text-muted-foreground">One screen to note a spend fast, made for your phone</span>
              </span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {QUICK_ADD_KINDS.map((k, index) => {
            const Icon = ICONS[k.id];
            return (
              <Fragment key={k.id}>
                {index === 2 && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setKind(k.id)} className="items-start gap-3 py-2">
                  <Icon className="mt-0.5" aria-hidden />
                  <span className="flex flex-col">
                    <span className="font-medium">{k.label}</span>
                    <span className="text-xs text-muted-foreground">{k.description}</span>
                  </span>
                </DropdownMenuItem>
              </Fragment>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={kind !== null} onOpenChange={(open) => !open && setKind(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {kind === "transfer" ? "Record a transfer" : `Add ${meta?.label.toLowerCase()}`}
            </DialogTitle>
            <DialogDescription>{meta?.description}</DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {kind === "transaction" && <TransactionForm accounts={accounts} categories={categories} onSaved={done} />}
            {kind === "transfer" && <TransferForm accounts={accounts} onSaved={done} />}
            {kind === "account" && <AccountForm onSaved={done} />}
            {kind === "income" && <IncomeForm accounts={accounts} onSaved={done} />}
            {kind === "commitment" && <CommitmentForm onSaved={done} />}
            {kind === "goal" && <GoalForm onSaved={done} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
