"use client";

import { Loader2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

interface FieldShellProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

/** Label, control, hint and error, wired together for screen readers. */
export function FieldShell({ label, error, hint, optional, className, children }: FieldShellProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-[13px] font-medium">
        {label}
        {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<typeof Input>, "id"> & {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  prefix?: string;
  wrapperClassName?: string;
};

export function TextField({ label, error, hint, optional, prefix, wrapperClassName, className, ...props }: TextFieldProps) {
  return (
    <FieldShell label={label} error={error} hint={hint} optional={optional} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          {prefix && (
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden>
              {prefix}
            </span>
          )}
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className={cn("h-10 bg-card", prefix && "pl-7", className)}
            {...props}
          />
        </div>
      )}
    </FieldShell>
  );
}

/** Amount input: text (not number) so "1,23,456.50" is accepted and parsed exactly. */
export function MoneyField(props: Omit<TextFieldProps, "inputMode" | "type"> & { currencySymbol?: string }) {
  const { currencySymbol = "₹", ...rest } = props;
  return <TextField inputMode="decimal" autoComplete="off" prefix={currencySymbol} placeholder="0" className="tabular" {...rest} />;
}

interface SelectFieldProps {
  label: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  placeholder?: string;
  className?: string;
}

export function SelectField({ label, value, onValueChange, options, error, hint, optional, placeholder, className }: SelectFieldProps) {
  return (
    <FieldShell label={label} error={error} hint={hint} optional={optional} className={className}>
      {({ id, describedBy, invalid }) => (
        <Select value={value} onValueChange={onValueChange}>
          <SelectTrigger id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className="h-10! w-full bg-card">
            <SelectValue placeholder={placeholder ?? "Choose…"} />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FieldShell>
  );
}

export function SubmitButton({ pending, children, className, ...props }: ComponentProps<typeof Button> & { pending: boolean }) {
  return (
    <Button type="submit" size="lg" disabled={pending} className={cn("h-10 px-4", className)} {...props}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

/** A segmented choice for 2–6 options, rendered as an accessible radio group. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  className?: string;
}) {
  return (
    <fieldset className={cn("flex flex-col gap-1.5", className)}>
      <legend className="mb-1.5 text-[13px] font-medium">{label}</legend>
      <div role="radiogroup" className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(o.value)}
              className={cn(
                "h-9 rounded-lg border px-3 text-[13px] font-medium transition-colors",
                checked ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground hover:border-input hover:bg-muted",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
