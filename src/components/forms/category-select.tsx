"use client";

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
import { FieldShell } from "./form-kit";
import type { CategoryGroupOption } from "./picker-types";

/** Category picker: parents as selectable headings, sub-categories indented beneath. */
export function CategorySelect({
  label = "Category",
  value,
  onValueChange,
  groups,
  error,
  optional = true,
  allowNone = true,
  className,
}: {
  label?: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
  groups: readonly CategoryGroupOption[];
  error?: string;
  optional?: boolean;
  allowNone?: boolean;
  className?: string;
}) {
  return (
    <FieldShell label={label} error={error} optional={optional} className={className}>
      {({ id, describedBy, invalid }) => (
        <Select value={value || "none"} onValueChange={onValueChange}>
          <SelectTrigger id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className="h-10! w-full bg-card">
            <SelectValue placeholder="Choose a category" />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {allowNone && (
              <>
                <SelectItem value="none">No category</SelectItem>
                <SelectSeparator />
              </>
            )}
            {groups.map((g) => (
              <SelectGroup key={g.id}>
                <SelectLabel className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: g.colour ?? "var(--muted-foreground)" }} />
                  {g.name}
                </SelectLabel>
                <SelectItem value={g.id}>{g.name} (general)</SelectItem>
                {g.children.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="pl-6">
                    {c.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
    </FieldShell>
  );
}
