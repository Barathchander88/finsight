"use client";

import { createContext, type ReactNode, use } from "react";
import type { DateFormatPreference, IsoDate } from "@/lib/finance/dates";

export interface AppPrefs {
  currency: string;
  locale: string;
  dateFormat: DateFormatPreference;
  timezone: string;
  /** Today in the user's timezone, resolved on the server. */
  today: IsoDate;
  fiscalYearStartMonth: number;
  defaultPeriod: string;
  /** Development preview without a database: forms explain instead of saving. */
  preview: boolean;
}

const AppPrefsContext = createContext<AppPrefs | null>(null);

export function AppPrefsProvider({ value, children }: { value: AppPrefs; children: ReactNode }) {
  return <AppPrefsContext value={value}>{children}</AppPrefsContext>;
}

/** Prefs when inside a provider, otherwise null (for components used in both places). */
export function useOptionalAppPrefs(): AppPrefs | null {
  return use(AppPrefsContext);
}

export function useAppPrefs(): AppPrefs {
  const prefs = use(AppPrefsContext);
  if (!prefs) throw new Error("useAppPrefs must be used inside AppPrefsProvider");
  return prefs;
}
