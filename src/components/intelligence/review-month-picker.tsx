"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { SelectField } from "@/components/forms/form-kit";
import type { ReviewMonthOption } from "@/lib/intelligence/monthly-review";

/** Picks the month to review; the choice lives in the address (?month=2026-11). */
export function ReviewMonthPicker({ value, options }: { value: string; options: ReviewMonthOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  return (
    <div className="w-full sm:w-56" aria-busy={pending || undefined}>
      <SelectField
        label="Month"
        value={value}
        options={options}
        onValueChange={(month) => startTransition(() => router.push(`${pathname}?month=${month}`, { scroll: false }))}
      />
    </div>
  );
}
