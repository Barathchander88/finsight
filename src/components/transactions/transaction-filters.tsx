"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import type { AccountOption, CategoryGroupOption } from "@/components/forms/picker-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import type { TransactionFilters } from "@/lib/transactions/query";
import { ENTRY_TYPE_LABELS } from "@/lib/validation/ledger";
import { cn } from "@/lib/utils";

const ALL = "all";
const TYPES = ["expense", "income", "refund", "transfer", "adjustment"] as const;

type FilterKey = "type" | "status" | "account" | "category" | "from" | "to" | "tag" | "batch" | "q";

/**
 * Search and filters for the transactions table. Every change goes into the
 * URL (and back to page 1), so a filtered view survives reloads and can be
 * linked to from charts.
 */
export function TransactionFiltersBar({
  filters,
  accounts,
  expenseCategories,
  incomeCategories,
  tags,
  batches,
}: {
  filters: TransactionFilters;
  accounts: readonly AccountOption[];
  expenseCategories: readonly CategoryGroupOption[];
  incomeCategories: readonly CategoryGroupOption[];
  tags: readonly string[];
  batches: ReadonlyArray<{ id: string; label: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(filters.q ?? "");
  const [pending, startTransition] = useTransition();

  const go = (changes: Partial<Record<FilterKey, string | undefined>>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (!v || v === ALL) next.delete(k);
      else next.set(k, v);
    }
    next.delete("page");
    const qs = next.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    go({ q: q.trim() || undefined });
  };

  const active = Boolean(
    filters.q ||
    filters.type ||
    filters.status ||
    filters.account ||
    filters.category ||
    filters.from ||
    filters.to ||
    filters.tag ||
    filters.batch,
  );

  return (
    <div
      className={cn("flex flex-col gap-2 rounded-lg border bg-card p-3 transition-opacity", pending && "opacity-70")}
      aria-busy={pending}
    >
      <form role="search" onSubmit={onSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search titles, notes, references and tags"
            aria-label="Search transactions"
            className="h-11 pl-9 sm:h-9"
            maxLength={120}
          />
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-11 sm:h-9">
          Search
        </Button>
      </form>

      {/* Phones: one horizontally scrollable row of filter chips; wider screens wrap. */}
      <div className="-mx-1 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0 [&::-webkit-scrollbar]:hidden">
        <FilterSelect
          label="Type"
          allLabel="All types"
          value={filters.type}
          onChange={(v) => go({ type: v })}
          options={TYPES.map((t) => ({ value: t, label: ENTRY_TYPE_LABELS[t] }))}
        />
        <FilterSelect
          label="Status"
          allLabel="Posted and pending"
          value={filters.status}
          onChange={(v) => go({ status: v })}
          options={[
            { value: "posted", label: "Posted" },
            { value: "pending", label: "Pending" },
          ]}
        />
        <FilterSelect
          label="Account"
          allLabel="All accounts"
          value={filters.account}
          onChange={(v) => go({ account: v })}
          options={accounts.map((a) => ({ value: a.id, label: a.isActive ? a.name : `${a.name} (archived)` }))}
        />
        <Select value={filters.category ?? ALL} onValueChange={(v) => go({ category: v })}>
          <SelectTrigger
            size="sm"
            aria-label="Category"
            className={cn("h-11! min-w-32 shrink-0 bg-card sm:h-8!", filters.category && "border-primary/60")}
          >
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            <SelectItem value="uncategorised">Uncategorised</SelectItem>
            <CategoryGroups title="Spending" groups={expenseCategories} />
            <CategoryGroups title="Income" groups={incomeCategories} />
          </SelectContent>
        </Select>
        {tags.length > 0 && (
          <FilterSelect
            label="Tag"
            allLabel="All tags"
            value={filters.tag}
            onChange={(v) => go({ tag: v })}
            options={tags.map((t) => ({ value: t, label: `#${t}` }))}
          />
        )}
        {batches.length > 0 && (
          <FilterSelect
            label="Import"
            allLabel="All entries"
            value={filters.batch}
            onChange={(v) => go({ batch: v })}
            options={batches.map((b) => ({ value: b.id, label: b.label }))}
          />
        )}
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          From
          <Input
            key={`from-${filters.from ?? ""}`}
            type="date"
            defaultValue={filters.from ?? ""}
            max={filters.to}
            onChange={(e) => go({ from: e.target.value || undefined })}
            className="h-11 w-36 sm:h-8"
            aria-label="From date"
          />
        </label>
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          To
          <Input
            key={`to-${filters.to ?? ""}`}
            type="date"
            defaultValue={filters.to ?? ""}
            min={filters.from}
            onChange={(e) => go({ to: e.target.value || undefined })}
            className="h-11 w-36 sm:h-8"
            aria-label="To date"
          />
        </label>
        {active && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 shrink-0 sm:h-8"
            onClick={() => {
              setQ("");
              go({
                q: undefined,
                type: undefined,
                status: undefined,
                account: undefined,
                category: undefined,
                from: undefined,
                to: undefined,
                tag: undefined,
                batch: undefined,
              });
            }}
          >
            <X aria-hidden />
            Clear filters
          </Button>
        )}
      </div>
    </div>
  );
}

function CategoryGroups({ title, groups }: { title: string; groups: readonly CategoryGroupOption[] }) {
  if (groups.length === 0) return null;
  return (
    <>
      <SelectSeparator />
      <SelectGroup>
        <SelectLabel>{title}</SelectLabel>
        {groups.map((g) => [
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
    </>
  );
}

function FilterSelect({
  label,
  allLabel,
  value,
  onChange,
  options,
}: {
  label: string;
  allLabel: string;
  value: string | undefined;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <Select value={value ?? ALL} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={label} className={cn("h-11! min-w-28 shrink-0 bg-card sm:h-8!", value && "border-primary/60")}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
