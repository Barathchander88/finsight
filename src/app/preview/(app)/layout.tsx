import { FlaskConical } from "lucide-react";
import { io } from "next/cache";
import { type ReactNode, Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TopBarControls, TopBarControlsSkeleton } from "@/components/layout/top-bar-controls";
import { DEMO_USER, demoWorkspace } from "@/lib/dev/demo-data";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/finance/dates";
import { previewNotifications } from "@/lib/notifications/from-workspace";
import { accountOptions, categoryOptions, prefsFromWorkspace } from "@/lib/workspace/prefs";

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      base="/preview"
      banner={
        <div className="flex items-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs md:px-8">
          <FlaskConical className="size-3.5 shrink-0 text-warning" aria-hidden />
          <p>
            <span className="font-semibold">Development preview.</span> Fictional sample records, calculated live. Nothing you add here is
            saved.
          </p>
        </div>
      }
      topBarEnd={
        <Suspense fallback={<TopBarControlsSkeleton />}>
          <PreviewControls />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}

async function PreviewControls() {
  await io();
  const w = demoWorkspace(todayIn(DEFAULT_TIMEZONE));
  return (
    <TopBarControls
      prefs={prefsFromWorkspace(w)}
      user={DEMO_USER}
      accounts={accountOptions(w)}
      categories={{ expense: categoryOptions(w, "expense"), income: categoryOptions(w, "income") }}
      notifications={previewNotifications(w, new Date().toISOString())}
      theme="system"
    />
  );
}
