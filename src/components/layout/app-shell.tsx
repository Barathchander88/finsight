import type { ReactNode } from "react";
import { AppBaseProvider } from "@/components/shared/use-app-href";
import { AppSidebar } from "./app-sidebar";
import { MobileNav } from "./mobile-nav";
import { TopBar } from "./top-bar";

/**
 * Responsive application frame: navy rail on desktop, top bar everywhere,
 * bottom bar on phones. `topBarEnd` holds the user-dependent controls so the
 * frame itself can render before the session is read.
 */
export function AppShell({
  topBarEnd,
  banner,
  children,
  base = "",
}: {
  topBarEnd: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
  /** "/preview" in the development preview. */
  base?: "" | "/preview";
}) {
  return (
    <AppBaseProvider base={base}>
      <div className="flex min-h-dvh">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {banner}
          <TopBar end={topBarEnd} />
          <main id="main" tabIndex={-1} className="flex-1 px-4 pt-6 pb-28 outline-none md:px-8 md:pb-12">
            <div className="mx-auto w-full max-w-[1320px]">{children}</div>
          </main>
        </div>
        <MobileNav />
      </div>
    </AppBaseProvider>
  );
}
