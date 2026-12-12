"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeftRight, HandCoins, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { deleteLiabilityAction, recordDebtPaymentAction, saveLiabilityAction } from "@/actions/debts";
import { AccountForm } from "@/components/forms/account-form";
import { CategorySelect } from "@/components/forms/category-select";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import type { AccountOption, CategoryGroupOption } from "@/components/forms/picker-types";
import { useActionForm } from "@/components/forms/use-action-form";
import { ConfirmAction } from "@/components/shared/confirm-action";
import { useAppPrefs } from "@/components/layout/app-prefs";
import { openQuickAdd } from "@/components/layout/quick-add-events";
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
import { LIABILITY_TYPES, type Liability } from "@/lib/data/rows";
import { parseMoney, sumMinor, toDecimalString } from "@/lib/finance/money";
import {
  bpToPercentText,
  type DebtPaymentInput,
  debtPaymentSchema,
  LIABILITY_TYPE_LABELS,
  type LiabilityFormInput,
  liabilityFormSchema,
} from "@/lib/validation/debts";

export function AddDebtButton({ accounts, variant = "default" }: { accounts: AccountOption[]; variant?: "default" | "outline" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add debt
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Add a debt</DialogTitle>
            <DialogDescription>
              Loans, EMIs and money you owe people. Credit cards are best added as card accounts and linked here.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <LiabilityForm accounts={accounts} onSaved={() => setOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Open = "pay" | "edit" | "delete" | null;

export function DebtActions({
  debt,
  outstandingMinor,
  accounts,
  chargeCategories,
}: {
  debt: Liability;
  outstandingMinor: number;
  accounts: AccountOption[];
  chargeCategories: CategoryGroupOption[];
}) {
  const [open, setOpen] = useState<Open>(null);
  const remove = useServerAction(deleteLiabilityAction);
  const close = () => setOpen(null);
  const linked = debt.linkedAccountId !== null;

  return (
    <>
      <div className="flex items-center gap-1.5">
        {linked ? (
          <Button size="sm" variant="outline" onClick={() => openQuickAdd("transfer")}>
            <ArrowLeftRight aria-hidden />
            Pay card
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setOpen("pay")} disabled={outstandingMinor <= 0}>
            <HandCoins aria-hidden />
            Record payment
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${debt.name}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setOpen("edit")}>
              <Pencil aria-hidden />
              Edit details
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setOpen("delete")}>
              <Trash2 aria-hidden />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={open === "pay" || open === "edit"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {open === "pay" ? `Record a payment on ${debt.name}` : `Edit ${debt.name}`}
            </DialogTitle>
            <DialogDescription>
              {open === "pay"
                ? "Split it the way your lender's statement does. Principal lowers the debt and isn't spending; interest and fees are expenses."
                : "Changing the outstanding amount here doesn't post any transaction."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {open === "pay" && (
              <PaymentForm
                debt={debt}
                outstandingMinor={outstandingMinor}
                accounts={accounts}
                chargeCategories={chargeCategories}
                onSaved={close}
              />
            )}
            {open === "edit" && <LiabilityForm debt={debt} accounts={accounts} onSaved={close} />}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmAction
        open={open === "delete"}
        onOpenChange={(o) => !o && close()}
        title={`Delete ${debt.name}?`}
        confirmLabel="Delete debt"
        onConfirm={() => void remove.run(debt.id)}
      >
        The debt and its payment split history are removed. Payments already posted stay in your transactions and account balances.
      </ConfirmAction>
    </>
  );
}

function money(minor: number | null): string {
  return minor === null ? "" : toDecimalString(minor);
}

const NEW_CARD = "__new_card__";

export function LiabilityForm({ debt, accounts, onSaved }: { debt?: Liability; accounts: AccountOption[]; onSaved: () => void }) {
  const form = useForm<LiabilityFormInput>({
    resolver: zodResolver(liabilityFormSchema, undefined, { raw: true }),
    defaultValues: debt
      ? {
          name: debt.name,
          type: debt.type,
          lender: debt.lender ?? "",
          principal: money(debt.originalPrincipalMinor),
          outstanding: toDecimalString(debt.outstandingMinor),
          rate: debt.interestRateBp === null ? "" : bpToPercentText(debt.interestRateBp),
          emi: money(debt.monthlyPaymentMinor),
          minimumDue: money(debt.minimumDueMinor),
          nextDueDate: debt.nextDueDate ?? "",
          startDate: debt.startDate ?? "",
          closureDate: debt.expectedClosureDate ?? "",
          linkedAccountId: debt.linkedAccountId ?? "none",
        }
      : {
          name: "",
          type: "personal_loan",
          lender: "",
          principal: "",
          outstanding: "",
          rate: "",
          emi: "",
          minimumDue: "",
          nextDueDate: "",
          startDate: "",
          closureDate: "",
          linkedAccountId: "none",
        },
  });
  const prefs = useAppPrefs();
  const { submit, pending, formError } = useActionForm(
    form,
    async (values: LiabilityFormInput) => {
      // Same rule as the server: no past due date, unless an edit keeps the stored one.
      const due = values.nextDueDate;
      if (due && due < prefs.today && due !== debt?.nextDueDate) {
        return { ok: false, error: "Check the highlighted fields", fieldErrors: { nextDueDate: "Choose today or a later date" } };
      }
      return saveLiabilityAction(values, debt?.id);
    },
    {
      onSuccess: () => {
        if (!debt) form.reset();
        onSaved();
      },
    },
  );
  const errors = form.formState.errors;
  const [type, linked] = useWatch({ control: form.control, name: ["type", "linkedAccountId"] });
  const isCard = type === "credit_card";
  // Cards added from this form show up straight away, before the page refreshes.
  const [addedCards, setAddedCards] = useState<AccountOption[]>([]);
  const [addingCard, setAddingCard] = useState(false);
  const cards = [
    ...accounts.filter((a) => a.nature === "liability" && a.isActive),
    ...addedCards.filter((c) => !accounts.some((a) => a.id === c.id)),
  ];
  const isLinked = isCard && linked && linked !== "none";

  return (
    <>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" placeholder="e.g. Bike loan" error={errors.name?.message} {...form.register("name")} />
        <Controller
          control={form.control}
          name="type"
          render={({ field }) => (
            <SelectField
              label="Type"
              value={field.value}
              onValueChange={(t) => {
                field.onChange(t);
                if (t !== "credit_card") form.setValue("linkedAccountId", "none");
              }}
              options={LIABILITY_TYPES.map((t) => ({ value: t, label: LIABILITY_TYPE_LABELS[t] }))}
              error={errors.type?.message}
            />
          )}
        />
        {isCard && (
          <Controller
            control={form.control}
            name="linkedAccountId"
            render={({ field }) => (
              <SelectField
                label="Card account"
                optional
                value={field.value ?? "none"}
                onValueChange={(v) => (v === NEW_CARD ? setAddingCard(true) : field.onChange(v))}
                options={[
                  { value: "none", label: "Not linked" },
                  ...cards.map((a) => ({ value: a.id, label: a.name })),
                  { value: NEW_CARD, label: "+ Add a new card" },
                ]}
                hint={
                  cards.length === 0
                    ? "No card accounts yet. Choose “+ Add a new card” to add one and link it"
                    : "Linked: the amount owed comes from the card's entries, counted once"
                }
                error={errors.linkedAccountId?.message}
                className="sm:col-span-2"
              />
            )}
          />
        )}
        <TextField label="Lender" optional placeholder="e.g. HDFC Bank, Ravi" error={errors.lender?.message} {...form.register("lender")} />
        <TextField
          label="Yearly interest rate (%)"
          optional
          inputMode="decimal"
          placeholder="e.g. 10.5"
          error={errors.rate?.message}
          {...form.register("rate")}
        />
        <MoneyField
          label="Amount borrowed"
          optional
          hint="Shows how much you've repaid"
          error={errors.principal?.message}
          {...form.register("principal")}
        />
        <MoneyField
          label="Outstanding now"
          hint={isLinked ? "Ignored while linked: the card's balance is used" : "What's left to repay today"}
          error={errors.outstanding?.message}
          {...form.register("outstanding")}
        />
        <MoneyField label="EMI" optional hint="Fixed monthly instalment" error={errors.emi?.message} {...form.register("emi")} />
        <MoneyField
          label="Minimum due"
          optional
          hint="Used when there's no EMI"
          error={errors.minimumDue?.message}
          {...form.register("minimumDue")}
        />
        <TextField
          label="Next due date"
          type="date"
          optional
          min={prefs.today}
          error={errors.nextDueDate?.message}
          {...form.register("nextDueDate")}
        />
        <TextField label="Started on" type="date" optional error={errors.startDate?.message} {...form.register("startDate")} />
        <TextField
          label="Expected to close"
          type="date"
          optional
          hint="From your loan schedule; FinSight doesn't guess it"
          error={errors.closureDate?.message}
          {...form.register("closureDate")}
        />
        <div className="flex flex-col gap-3 sm:col-span-2">
          <FormError message={formError} />
          <SubmitButton pending={pending} className="self-start">
            {debt ? "Save changes" : "Add debt"}
          </SubmitButton>
        </div>
      </form>
      {/* Outside the form above: a nested form's submit must not bubble into it. */}
      <Dialog open={addingCard} onOpenChange={setAddingCard}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add a credit card</DialogTitle>
            <DialogDescription>
              The card becomes an account you can record spends on. It&apos;s linked to this debt as soon as it&apos;s saved.
            </DialogDescription>
          </DialogHeader>
          <AccountForm
            defaultType="credit_card"
            submitLabel="Add card"
            onSaved={(created) => {
              if (created) {
                setAddedCards((prev) => [
                  ...prev,
                  { id: created.id, name: created.name, nature: "liability", type: "credit_card", isActive: true },
                ]);
                form.setValue("linkedAccountId", created.id, { shouldDirty: true });
                if (!form.getValues("name").trim()) form.setValue("name", created.name);
              }
              setAddingCard(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function PaymentForm({
  debt,
  outstandingMinor,
  accounts,
  chargeCategories,
  onSaved,
}: {
  debt: Liability;
  outstandingMinor: number;
  accounts: AccountOption[];
  chargeCategories: CategoryGroupOption[];
  onSaved: () => void;
}) {
  const prefs = useAppPrefs();
  const payFrom = accounts.filter((a) => a.isActive && a.nature === "asset");
  const financial = chargeCategories.find((g) => /financ/i.test(g.name));
  const interestCategory = financial?.children.find((c) => /interest/i.test(c.name)) ?? financial;
  const form = useForm<DebtPaymentInput>({
    resolver: zodResolver(debtPaymentSchema, undefined, { raw: true }),
    defaultValues: {
      liabilityId: debt.id,
      date: prefs.today,
      principal: "",
      interest: "",
      fees: "",
      accountId: payFrom[0]?.id ?? "",
      chargesCategoryId: interestCategory?.id ?? "none",
      notes: "",
    },
  });
  const { submit, pending, formError } = useActionForm(form, recordDebtPaymentAction, { onSuccess: onSaved });
  const errors = form.formState.errors;
  const [principal, interest, fees] = useWatch({ control: form.control, name: ["principal", "interest", "fees"] });
  const part = (v: string | undefined) => {
    const r = v ? parseMoney(v, "INR") : null;
    return r?.ok ? r.minor : 0;
  };
  const total = sumMinor([part(principal), part(interest), part(fees)]);

  if (payFrom.length === 0) return <p className="text-sm text-muted-foreground">Add a bank or cash account to pay from first.</p>;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-3">
      <p className="rounded-lg bg-muted/60 p-3 text-sm sm:col-span-3">
        Outstanding <Money minor={outstandingMinor} currency={prefs.currency} locale={prefs.locale} className="font-semibold" />
        {debt.monthlyPaymentMinor !== null && (
          <>
            {" · EMI "}
            <Money minor={debt.monthlyPaymentMinor} currency={prefs.currency} locale={prefs.locale} trim />
          </>
        )}
      </p>
      <MoneyField label="Principal" hint="Lowers the debt" error={errors.principal?.message} {...form.register("principal")} />
      <MoneyField label="Interest" optional error={errors.interest?.message} {...form.register("interest")} />
      <MoneyField label="Fees" optional error={errors.fees?.message} {...form.register("fees")} />
      <Controller
        control={form.control}
        name="accountId"
        render={({ field }) => (
          <SelectField
            label="Paid from"
            value={field.value}
            onValueChange={field.onChange}
            options={payFrom.map((a) => ({ value: a.id, label: a.name }))}
            error={errors.accountId?.message}
          />
        )}
      />
      <TextField label="Date" type="date" max={prefs.today} error={errors.date?.message} {...form.register("date")} />
      <Controller
        control={form.control}
        name="chargesCategoryId"
        render={({ field }) => (
          <CategorySelect
            label="Interest and fees go to"
            value={field.value}
            onValueChange={field.onChange}
            groups={chargeCategories}
            error={errors.chargesCategoryId?.message}
          />
        )}
      />
      <TextField label="Note" optional wrapperClassName="sm:col-span-3" error={errors.notes?.message} {...form.register("notes")} />
      <p className="text-sm text-muted-foreground sm:col-span-3" aria-live="polite">
        Total paid: <Money minor={total} currency={prefs.currency} locale={prefs.locale} className="font-semibold text-foreground" />
      </p>
      <div className="flex flex-col gap-3 sm:col-span-3">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          Record payment
        </SubmitButton>
      </div>
    </form>
  );
}
