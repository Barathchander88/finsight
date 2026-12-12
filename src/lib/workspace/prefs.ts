import type { AppPrefs } from "@/components/layout/app-prefs";
import type { Workspace } from "./types";

export function prefsFromWorkspace(w: Workspace): AppPrefs {
  return {
    currency: w.settings.currency,
    locale: w.settings.locale,
    dateFormat: w.settings.dateFormat,
    timezone: w.settings.timezone,
    today: w.settings.today,
    fiscalYearStartMonth: w.settings.fiscalYearStartMonth,
    defaultPeriod: w.settings.defaultPeriod,
    preview: w.mode === "preview",
  };
}

/** Options for account pickers: active accounts first. */
export function accountOptions(w: Workspace, { includeArchived = false } = {}) {
  return w.accounts
    .filter((a) => includeArchived || a.isActive)
    .map((a) => ({ id: a.id, name: a.name, nature: a.nature, type: a.type, isActive: a.isActive }));
}

/** Category options grouped under their parents, for pickers. */
export function categoryOptions(w: Workspace, type: "expense" | "income") {
  const active = w.categories.filter((c) => c.type === type && !c.isArchived);
  const parents = active.filter((c) => !c.parentId).sort((a, b) => a.name.localeCompare(b.name));
  return parents.map((p) => ({
    id: p.id,
    name: p.name,
    colour: p.colour,
    children: active
      .filter((c) => c.parentId === p.id)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ id: c.id, name: c.name })),
  }));
}
