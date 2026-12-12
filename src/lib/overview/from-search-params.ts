import type { IsoDate } from "@/lib/finance/dates";
import { isPeriodPreset, periodFromSearchParams, resolvePeriod, type ResolvedPeriod } from "@/lib/finance/periods";

/** Resolve the reporting period from the URL, falling back to the user's default. */
export function periodFromUrl(
  searchParams: Record<string, string | string[] | undefined>,
  today: IsoDate,
  prefs: { defaultPeriod: string; fiscalYearStartMonth: number },
): ResolvedPeriod {
  const fallback = isPeriodPreset(prefs.defaultPeriod) ? prefs.defaultPeriod : "this-month";
  const selection = periodFromSearchParams(searchParams, fallback);
  return resolvePeriod(selection.preset, today, {
    fiscalYearStartMonth: prefs.fiscalYearStartMonth,
    custom: selection.custom ?? undefined,
  });
}
