import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One headline figure. `source` says where the number comes from (table and
 * filter), so every figure on the admin pages can be checked.
 */
export function Stat({
  label,
  value,
  detail,
  source,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  source: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-card", className)}>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {detail && <p className="mt-0.5 text-[13px] text-muted-foreground">{detail}</p>}
      <p className="mt-2 border-t pt-2 text-[11px] leading-snug text-muted-foreground">{source}</p>
    </div>
  );
}

export function AdminPageHeader({ title, description }: { title: string; description: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
    </header>
  );
}

export function AdminSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-muted/70" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-muted/70" />
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
