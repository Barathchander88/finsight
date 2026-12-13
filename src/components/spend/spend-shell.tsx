import type { ReactNode } from "react";
import { NotificationPrompt } from "@/components/notifications/notification-prompt";

/** A focused, phone-sized frame for the spend screen: no sidebar, no top bar. */
export function SpendShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">Add a spend</h1>
        {children}
      </main>
      <NotificationPrompt />
    </div>
  );
}

export function SpendSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4" aria-busy="true">
      <div className="mx-auto mt-10 h-14 w-48 animate-pulse rounded-xl bg-muted" />
      <div className="h-10 animate-pulse rounded-full bg-muted" />
      <div className="h-11 animate-pulse rounded-xl bg-muted" />
      <div className="h-11 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
