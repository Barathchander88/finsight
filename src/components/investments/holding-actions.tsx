"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { deleteHoldingAction, saveHoldingAction, updateValuationAction } from "@/actions/investments";
import { FormError, MoneyField, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { ConfirmAction } from "@/components/shared/confirm-action";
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
import { Textarea } from "@/components/ui/textarea";
import { ASSET_TYPES, type Holding } from "@/lib/data/rows";
import { toDecimalString } from "@/lib/finance/money";
import {
  ASSET_TYPE_LABELS,
  type HoldingFormInput,
  holdingFormSchema,
  type ValuationFormInput,
  valuationFormSchema,
} from "@/lib/validation/investments";

/** "Add investment" button with its dialog. */
export function AddHoldingButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={variant} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Add investment
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Add an investment</DialogTitle>
            <DialogDescription>
              Enter what you put in and, if you know it, today&apos;s value. FinSight never fetches prices.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <HoldingForm onSaved={() => setOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Open = "edit" | "value" | "delete" | null;

export function HoldingActions({ holding }: { holding: Holding }) {
  const [open, setOpen] = useState<Open>(null);
  const remove = useServerAction(deleteHoldingAction);
  const close = () => setOpen(null);
  return (
    <>
      <div className="flex items-center justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => setOpen("value")}>
          <RefreshCw aria-hidden />
          <span className="sr-only sm:not-sr-only">Update value</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label={`More actions for ${holding.name}`}>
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

      <Dialog open={open === "edit" || open === "value"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {open === "value" ? `Update ${holding.name}` : `Edit ${holding.name}`}
            </DialogTitle>
            <DialogDescription>
              {open === "value"
                ? "Enter the value your statement or app shows, and the date it shows it for."
                : "Values are what you enter; FinSight never fetches prices."}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            {open === "value" && <ValuationForm holding={holding} onSaved={close} />}
            {open === "edit" && <HoldingForm holding={holding} onSaved={close} />}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmAction
        open={open === "delete"}
        onOpenChange={(o) => !o && close()}
        title={`Delete ${holding.name}?`}
        confirmLabel="Delete investment"
        onConfirm={() => void remove.run(holding.id)}
      >
        It is removed from your portfolio and net worth. Your accounts and transactions don&apos;t change.
      </ConfirmAction>
    </>
  );
}

export function HoldingForm({ holding, onSaved }: { holding?: Holding; onSaved: () => void }) {
  const prefs = useAppPrefs();
  const form = useForm<HoldingFormInput>({
    resolver: zodResolver(holdingFormSchema, undefined, { raw: true }),
    defaultValues: holding
      ? {
          name: holding.name,
          assetType: holding.assetType,
          institution: holding.institution ?? "",
          invested: toDecimalString(holding.investedMinor),
          currentValue: holding.currentValueMinor === null ? "" : toDecimalString(holding.currentValueMinor),
          valuationDate: holding.valuationDate ?? "",
          units: holding.units ?? "",
          investmentDate: holding.investmentDate ?? "",
          notes: holding.notes ?? "",
        }
      : {
          name: "",
          assetType: "mutual_fund",
          institution: "",
          invested: "",
          currentValue: "",
          valuationDate: prefs.today,
          units: "",
          investmentDate: "",
          notes: "",
        },
  });
  const { submit, pending, formError } = useActionForm(form, (values: HoldingFormInput) => saveHoldingAction(values, holding?.id), {
    onSuccess: () => {
      if (!holding) form.reset();
      onSaved();
    },
  });
  const errors = form.formState.errors;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="Name" placeholder="e.g. Nifty 50 index fund" error={errors.name?.message} {...form.register("name")} />
      <Controller
        control={form.control}
        name="assetType"
        render={({ field }) => (
          <SelectField
            label="Type"
            value={field.value}
            onValueChange={field.onChange}
            options={ASSET_TYPES.map((t) => ({ value: t, label: ASSET_TYPE_LABELS[t] }))}
            error={errors.assetType?.message}
          />
        )}
      />
      <TextField
        label="Held with"
        optional
        placeholder="e.g. Zerodha, SBI"
        error={errors.institution?.message}
        {...form.register("institution")}
      />
      <TextField
        label="Invested on"
        type="date"
        optional
        max={prefs.today}
        error={errors.investmentDate?.message}
        {...form.register("investmentDate")}
      />
      <MoneyField
        label="Amount invested"
        hint="Everything you've put in so far"
        error={errors.invested?.message}
        {...form.register("invested")}
      />
      <TextField
        label="Units"
        optional
        inputMode="decimal"
        placeholder="e.g. 38.4271"
        error={errors.units?.message}
        {...form.register("units")}
      />
      <MoneyField
        label="Current value"
        optional
        hint="Leave empty if you don't know; it counts at cost"
        error={errors.currentValue?.message}
        {...form.register("currentValue")}
      />
      <TextField
        label="Value as of"
        type="date"
        optional
        max={prefs.today}
        error={errors.valuationDate?.message}
        {...form.register("valuationDate")}
      />
      <label className="flex flex-col gap-1.5 text-[13px] font-medium sm:col-span-2">
        <span>
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <Textarea rows={2} {...form.register("notes")} aria-invalid={errors.notes ? true : undefined} />
        {errors.notes?.message && <span className="text-xs text-destructive">{errors.notes.message}</span>}
      </label>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          {holding ? "Save changes" : "Add investment"}
        </SubmitButton>
      </div>
    </form>
  );
}

function ValuationForm({ holding, onSaved }: { holding: Holding; onSaved: () => void }) {
  const prefs = useAppPrefs();
  const form = useForm<ValuationFormInput>({
    resolver: zodResolver(valuationFormSchema, undefined, { raw: true }),
    defaultValues: {
      currentValue: holding.currentValueMinor === null ? "" : toDecimalString(holding.currentValueMinor),
      valuationDate: prefs.today,
    },
  });
  const { submit, pending, formError } = useActionForm(form, (values: ValuationFormInput) => updateValuationAction(holding.id, values), {
    onSuccess: onSaved,
  });
  const errors = form.formState.errors;
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <p className="rounded-lg bg-muted/60 p-3 text-sm sm:col-span-2">
        Invested <Money minor={holding.investedMinor} currency={prefs.currency} locale={prefs.locale} className="font-semibold" />
      </p>
      <MoneyField label="Current value" error={errors.currentValue?.message} {...form.register("currentValue")} />
      <TextField
        label="Value as of"
        type="date"
        max={prefs.today}
        error={errors.valuationDate?.message}
        {...form.register("valuationDate")}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <SubmitButton pending={pending} className="self-start">
          Save value
        </SubmitButton>
      </div>
    </form>
  );
}
