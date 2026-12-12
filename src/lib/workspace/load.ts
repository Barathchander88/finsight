import "server-only";

import { io } from "next/cache";
import { notFound } from "next/navigation";
import { demoWorkspace } from "@/lib/dev/demo-data";
import { isPreviewEnabled } from "@/lib/dev/preview";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";
import { requireWorkspace } from "@/services/workspace";
import type { Workspace } from "./types";

/** The signed-in user's workspace (redirects to sign-in or onboarding as needed). */
export function liveWorkspace(): Promise<Workspace> {
  return requireWorkspace();
}

/** The development preview's sample workspace. A 404 in production. */
export async function previewWorkspace(): Promise<Workspace> {
  // Request time, never prerendered: "today" must be the visitor's today.
  await io();
  if (!isPreviewEnabled()) notFound();
  return demoWorkspace(todayIn(DEFAULT_TIMEZONE));
}

export type WorkspaceSource = "live" | "preview";

export function loadWorkspace(source: WorkspaceSource): Promise<Workspace> {
  return source === "preview" ? previewWorkspace() : liveWorkspace();
}
