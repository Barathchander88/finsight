import type { ReactNode } from "react";
import { AppPrefsProvider } from "@/components/layout/app-prefs";
import { prefsFromWorkspace } from "@/lib/workspace/prefs";
import type { Workspace } from "@/lib/workspace/types";

/** Gives a module page's client components the user's preferences and preview flag. */
export function ModuleFrame({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  return <AppPrefsProvider value={prefsFromWorkspace(workspace)}>{children}</AppPrefsProvider>;
}
