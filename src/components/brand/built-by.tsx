import { cn } from "@/lib/utils";

/** The studio that builds FinSight. Used in metadata and the credit line. */
export const STUDIO_NAME = "Viborithm Nexus";

/**
 * The Viborithm Nexus symbol ("the lit path"): three lines (creativity,
 * intelligence, engineering) run toward one point and leave it open as light.
 * Lines use currentColor so the mark follows the theme; the light is Lumen.
 * Masters live in the viborithm-nexus repo under brand/logo/.
 */
export function StudioMark({ className }: { className?: string }) {
  return (
    <svg viewBox="4 5 57 53" fill="none" aria-hidden className={cn("h-3.5 w-auto", className)}>
      <path d="M8 11 C14 13 20.5 18.5 24.5 25" className="stroke-current" strokeWidth="7" strokeLinecap="round" />
      <path d="M56 11 L40 25" className="stroke-current" strokeWidth="7" strokeLinecap="square" />
      <path d="M32 42 V53 H19" className="stroke-current" strokeWidth="7" strokeLinecap="square" strokeLinejoin="miter" />
      <circle cx="32" cy="33" r="4.5" fill="#FFB547" />
    </svg>
  );
}

/**
 * "Built by Viborithm Nexus" credit. Plain text, not a link, until the
 * studio site is live at an address we control.
 */
export function BuiltBy({ className }: { className?: string }) {
  return (
    <p data-testid="built-by" className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <span>Built by</span> <StudioMark className="text-foreground/80" />
      <span className="font-semibold text-foreground/80">{STUDIO_NAME}</span>
    </p>
  );
}
