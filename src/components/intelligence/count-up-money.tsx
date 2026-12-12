"use client";

import { useEffect, useState } from "react";
import { moneyAriaLabel, moneyParts } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

const DURATION_MS = 600;

/**
 * The hero figure. The server renders the exact amount; on load it counts up
 * once from zero in at most 600 ms (skipped when the user prefers reduced
 * motion). Every frame is a whole number of paise, so no float ever reaches
 * the screen, and screen readers only ever hear the final amount in words.
 */
export function CountUpMoney({
  minor,
  currency,
  locale,
  className,
}: {
  minor: number;
  currency: string;
  locale: string;
  className?: string;
}) {
  // null = show the exact amount; a number = a frame of the count-up.
  const [frameMinor, setFrameMinor] = useState<number | null>(null);

  useEffect(() => {
    if (minor === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - start) / DURATION_MS, 1);
      const eased = 1 - (1 - t) ** 3;
      // Whole rupees while counting when the final amount has no paise, so the width never jumps.
      const step = minor % 100 === 0 ? 100 : 1;
      setFrameMinor(t >= 1 ? null : Math.trunc((minor * eased) / step) * step);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      setFrameMinor(null);
    };
  }, [minor]);

  const shown = frameMinor ?? minor;
  const p = moneyParts(shown, currency, { locale, trimZeroFraction: minor % 100 === 0 });
  return (
    <span className={cn("figure-hero inline-flex items-baseline whitespace-nowrap", className)}>
      <span className="sr-only">{moneyAriaLabel(minor, currency, locale)}</span>
      <span aria-hidden="true" className="contents">
        {p.sign && <span>{p.sign}</span>}
        {p.symbolFirst && <span className="mr-[0.05em] text-[0.55em] font-semibold opacity-55">{p.symbol}</span>}
        <span>{p.integer}</span>
        {p.fraction && (
          <span className="text-[0.45em] opacity-55">
            {p.decimal}
            {p.fraction}
          </span>
        )}
        {!p.symbolFirst && <span className="ml-[0.1em] text-[0.55em] opacity-55">{p.symbol}</span>}
      </span>
    </span>
  );
}
