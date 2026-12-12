import { cn } from "@/lib/utils";

/**
 * The FinSight mark: a ledger line rising through a lens. Drawn in
 * currentColor so it sits on navy or paper.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden className={cn("size-7", className)}>
      <rect x="1" y="1" width="30" height="30" rx="9" className="fill-current opacity-10" />
      <circle cx="16" cy="16" r="9.25" className="stroke-current" strokeWidth="2" opacity="0.55" />
      <path
        d="M7.5 20.5 13 15l3.5 3.5L24.5 10.5"
        className="stroke-current"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24.5" cy="10.5" r="2.25" fill="#B3A6F0" />
    </svg>
  );
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      <span className="font-heading text-[1.2rem] font-semibold tracking-[-0.01em]">FinSight</span>
    </span>
  );
}
