import { AlertTriangle, CheckCircle2, Circle, Clock, PauseCircle, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "positive" | "warning" | "negative" | "neutral" | "info" | "muted";

const tones: Record<StatusTone, { cls: string; Icon: typeof Circle }> = {
  positive: { cls: "bg-income-soft text-income", Icon: CheckCircle2 },
  warning: { cls: "bg-warning-soft text-warning", Icon: AlertTriangle },
  negative: { cls: "bg-expense-soft text-expense", Icon: XCircle },
  neutral: { cls: "bg-muted text-foreground/80", Icon: Circle },
  info: { cls: "bg-invest-soft text-invest", Icon: Clock },
  muted: { cls: "bg-muted text-muted-foreground", Icon: PauseCircle },
};

/** A status in words with an icon: never colour alone. */
export function StatusBadge({
  tone,
  children,
  className,
  icon = true,
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
  icon?: boolean;
}) {
  const t = tones[tone];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        t.cls,
        className,
      )}
    >
      {icon && <t.Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}
