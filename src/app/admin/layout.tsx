import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminSkeleton } from "@/components/admin/stat";
import { HOME_ROUTE } from "@/constants/routes";
import { requireAdmin } from "@/lib/admin/dal";

export const metadata: Metadata = {
  title: { template: "%s · FinSight admin", default: "FinSight admin" },
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Owner-only frame, separate from the app's own shell and navigation. The
 * proxy already hides /admin from everyone else; this checks again on the
 * server before anything (even the navigation) renders, and every page and
 * action checks once more.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8">
          <AdminSkeleton />
        </div>
      }
    >
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}

async function AdminGate({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4.5 text-primary" aria-hidden />
            FinSight admin
          </p>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden max-w-56 truncate text-muted-foreground sm:inline">{admin.email}</span>
            <Link
              href={HOME_ROUTE}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft className="size-4" aria-hidden />
              Back to the app
            </Link>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 md:flex-row md:gap-8 md:py-8">
        <AdminNav />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
