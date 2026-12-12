"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Scale } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { adjustBalanceAction, setAccountArchivedAction } from "@/actions/accounts";
import { AccountForm } from "@/components/forms/account-form";
import { FormError, MoneyField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { Money } from "@/components/shared/money";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AccountType } from "@/lib/calculations/types";
import { toDecimalString } from "@/lib/finance/money";
import { type BalanceAdjustmentInput, balanceAdjustmentSchema } from "@/lib/validation/accounts";

export interface AccountActionTarget {
  id: string;
  name: string;
  type: AccountType;
  nature: "asset" | "liability";
  institution: string | null;
  currency: string;
  openingBalanceMinor: number;
  openingBalanceDate: string;
  isActive: boolean;
  balanceMinor: number;
}

type Open = "edit" | "adjust" | null;

/** Edit, correct the balance of, or archive one account. */
export function AccountActions({ account, variant = "menu" }: { account: AccountActionTarget; variant?: "menu" | "buttons" }) {
  const [open, setOpen] = useState<Open>(null);
  const archive = useServerAction(setAccountArchivedAction);
  const close = () => setOpen(null);

  const toggleArchive = () => void archive.run(account.id, account.isActive);

  return (
    <>
      {variant === "buttons" ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen("adjust")}>
            <Scale aria-hidden />
            Match bank balance
          </Button>
          <Button size="sm" variant="outline" onClick={() => setOpen("edit")}>
            <Pencil aria-hidden />
            Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={toggleArchive} disabled={archive.pending}>
            {account.isActive ? <Archive aria-hidden /> : <ArchiveRestore aria-hidden />}
            {account.isActive ? "Archive" : "Restore"}
          </Button>
        </div>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${account.name}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setOpen("adjust")}>
              <Scale aria-hidden />
              Match bank balance
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setOpen("edit")}>
              <Pencil aria-hidden />
              Edit details
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={toggleArchive} disabled={archive.pending}>
              {account.isActive ? <Archive aria-hidden /> : <ArchiveRestore aria-hidden />}
              {account.isActive ? "Archive" : "Restore"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Dialog open={open !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {open === "edit" ? `Edit ${account.name}` : `Match ${account.name} to your bank`}
            </DialogTitle>
            <DialogDescription>
              {open === "edit"
                ? "Changing the opening balance changes every balance after it."
                : "Enter what your bank or card statement shows. FinSight records the difference as an adjustment entry you can see and undo."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {open === "edit" && (
              <AccountForm
                onSaved={close}
                initial={{
                  id: account.id,
                  values: {
                    name: account.name,
                    type: account.type,
                    institution: account.institution ?? "",
                    currency: account.currency,
                    openingBalance: toDecimalString(account.openingBalanceMinor, account.currency),
                    openingBalanceDate: account.openingBalanceDate,
                  },
                }}
              />
            )}
            {open === "adjust" && <AdjustBalanceForm account={account} onSaved={close} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function AdjustBalanceForm({ account, onSaved }: { account: AccountActionTarget; onSaved: () => void }) {
  const prefs = useAppPrefs();
  const form = useForm<BalanceAdjustmentInput>({
    resolver: zodResolver(balanceAdjustmentSchema, undefined, { raw: true }),
    defaultValues: { accountId: account.id, actualBalance: "", date: prefs.today, note: "" },
  });
  const { submit, pending, formError } = useActionForm(form, adjustBalanceAction, { onSuccess: onSaved });
  const errors = form.formState.errors;
  const isCard = account.nature === "liability";

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-lg bg-muted/60 p-3 text-sm sm:col-span-2">
        {isCard ? "FinSight thinks you owe " : "FinSight's balance is "}
        <Money minor={account.balanceMinor} currency={account.currency} locale={prefs.locale} className="font-semibold" />
      </div>
      <MoneyField
        label={isCard ? "Amount owed on your statement" : "Balance your bank shows"}
        hint="Use a minus sign for an overdraft"
        error={errors.actualBalance?.message}
        {...form.register("actualBalance")}
      />
      <TextField label="As of" type="date" max={prefs.today} error={errors.date?.message} {...form.register("date")} />
      <TextField
        label="Note"
        optional
        placeholder="e.g. Bank charges I missed"
        wrapperClassName="sm:col-span-2"
        error={errors.note?.message}
        {...form.register("note")}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          Record adjustment
        </SubmitButton>
      </div>
    </form>
  );
}
