"use client";

import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { openQuickAdd, type QuickAddKind } from "@/components/layout/quick-add-events";
import { Button } from "@/components/ui/button";

/** Opens the matching Quick add dialog from anywhere on the page. */
export function AddButton({
  kind,
  label,
  variant = "ghost",
  children,
}: {
  kind: QuickAddKind;
  label: string;
  variant?: "ghost" | "outline" | "default";
  children?: ReactNode;
}) {
  return (
    <Button type="button" size="sm" variant={variant} onClick={() => openQuickAdd(kind)}>
      {children ?? <Plus aria-hidden />}
      {label}
    </Button>
  );
}
