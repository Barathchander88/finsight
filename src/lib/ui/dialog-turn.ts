"use client";

/**
 * One app-level pop-up at a time: the "New version ready" and "Turn on
 * notifications" pop-ups take turns instead of stacking. Module state, shared
 * by every component in the page.
 */
let holder: string | null = null;

export function claimDialogTurn(id: string): boolean {
  if (holder && holder !== id) return false;
  holder = id;
  return true;
}

export function releaseDialogTurn(id: string): void {
  if (holder === id) holder = null;
}

export function dialogTurnHolder(): string | null {
  return holder;
}
