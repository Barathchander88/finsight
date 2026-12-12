import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A calm Overview section ("Banknote" direction): a hairline rule and a
 * title instead of a card. `surface` gives it a paper panel (12px radius)
 * where the grouping matters, as for the passbook.
 */
export function OverviewSection({
  id,
  title,
  description,
  action,
  children,
  className,
  surface = false,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  surface?: boolean;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("min-w-0 scroll-mt-20 border-t border-rule pt-5", className)}>
      <header className="mb-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-[17px] leading-snug font-semibold">
            {title}
          </h2>
          {description && <div className="mt-0.5 text-[13px] text-muted-foreground">{description}</div>}
        </div>
        {action && <div className="-mt-1 shrink-0">{action}</div>}
      </header>
      {surface ? <div className="rounded-[12px] bg-card px-4 py-1 shadow-[0_0_0_1px_var(--card-edge)] sm:px-5">{children}</div> : children}
    </section>
  );
}

/** A small text link for section headers, thumb-sized on phones. */
export function SectionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-[10px] px-2 text-[13px] font-medium text-lavender underline-offset-4 hover:underline sm:min-h-8"
    >
      {children}
    </Link>
  );
}
