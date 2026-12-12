import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A page section ("Banknote" direction, docs/DESIGN_DIRECTION.md): a quiet
 * paper surface with a 12px radius and a hairline edge, no drop shadow.
 * `min-w-0` lets it shrink inside grids, so wide content never pushes the
 * page sideways on a phone.
 */
export function Panel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section aria-labelledby={headingId} className={cn("flex min-w-0 flex-col rounded-lg border bg-card", className)}>
      <header className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
        <div className="min-w-0">
          <h2 id={headingId} className="text-[17px] font-semibold tracking-[-0.005em]">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="-mt-1 shrink-0">{action}</div>}
      </header>
      <div className={cn("min-w-0 flex-1 px-4 pb-4 sm:px-5 sm:pb-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Page title block. Actions wrap under the title on phones. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-heading text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] md:text-[2rem]">{title}</h1>
        {description && <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
