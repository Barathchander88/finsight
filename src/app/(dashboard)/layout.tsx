import { type ReactNode, Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ProductBanner } from "@/components/layout/product-banner";
import { TopBarControls, TopBarControlsSkeleton } from "@/components/layout/top-bar-controls";
import { getProfile, requireUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/finance/dates";
import { loadAccountOptions, loadCategoryOptions, loadNotifications } from "@/services/records";

/**
 * Signed-in frame. The rail, top bar and bottom bar are static and prerendered;
 * the session-dependent controls stream in behind a skeleton.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      topBarEnd={
        <Suspense fallback={<TopBarControlsSkeleton />}>
          <SignedInControls />
        </Suspense>
      }
    >
      <Suspense fallback={null}>
        <ProductBanner />
      </Suspense>
      {children}
    </AppShell>
  );
}

async function SignedInControls() {
  const user = await requireUser();
  const [profile, accounts, categories, notifications] = await Promise.all([
    getProfile(),
    loadAccountOptions(user.id),
    loadCategoryOptions(user.id),
    loadNotifications(user.id),
  ]);
  const timezone = profile?.timezone ?? "Asia/Kolkata";

  return (
    <TopBarControls
      prefs={{
        currency: profile?.defaultCurrency ?? "INR",
        locale: profile?.numberFormat ?? "en-IN",
        dateFormat: profile?.dateFormat ?? "D MMM YYYY",
        timezone,
        today: todayIn(timezone),
        fiscalYearStartMonth: profile?.fiscalYearStartMonth ?? 4,
        defaultPeriod: profile?.defaultPeriod ?? "this-month",
        preview: false,
      }}
      user={{ name: profile?.fullName ?? null, email: profile?.email ?? user.email }}
      accounts={accounts}
      categories={categories}
      notifications={notifications}
      theme={profile?.theme ?? "system"}
    />
  );
}
