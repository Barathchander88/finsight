"use client";

import { usePathname } from "next/navigation";
import type { AccountOption, CategoryOptions } from "@/components/forms/picker-types";
import { NotificationPrompt } from "@/components/notifications/notification-prompt";
import type { AppNotification } from "@/lib/data/rows";
import { isPeriodPreset } from "@/lib/finance/periods";
import { type AppPrefs, AppPrefsProvider } from "./app-prefs";
import { NotificationsPopover } from "./notifications-popover";
import { PeriodSelector } from "./period-selector";
import { QuickAdd } from "./quick-add";
import { ThemeSync, UserMenu } from "./user-menu";

/** Pages whose figures follow the reporting period. */
const PERIOD_PAGES = ["/overview", "/preview"];

/**
 * The signed-in controls in the top bar. Rendered inside a Suspense boundary
 * because they depend on the session; the frame around them is static.
 */
export function TopBarControls({
  prefs,
  user,
  accounts,
  categories,
  notifications,
  theme,
}: {
  prefs: AppPrefs;
  user: { name: string | null; email: string | null };
  accounts: readonly AccountOption[];
  categories: CategoryOptions;
  notifications: AppNotification[];
  theme: "light" | "dark" | "system";
}) {
  const pathname = usePathname();
  const showPeriod = PERIOD_PAGES.includes(pathname);

  return (
    <AppPrefsProvider value={prefs}>
      {showPeriod && (
        <PeriodSelector
          today={prefs.today}
          defaultPeriod={isPeriodPreset(prefs.defaultPeriod) ? prefs.defaultPeriod : "this-month"}
          fiscalYearStartMonth={prefs.fiscalYearStartMonth}
        />
      )}
      <QuickAdd accounts={accounts} categories={categories} />
      <NotificationsPopover notifications={notifications} preview={prefs.preview} />
      <UserMenu name={user.name} email={user.email} preview={prefs.preview} />
      {!prefs.preview && <ThemeSync theme={theme} />}
      {!prefs.preview && <NotificationPrompt />}
    </AppPrefsProvider>
  );
}

export function TopBarControlsSkeleton() {
  return (
    <div className="flex items-center gap-2" aria-hidden>
      <div className="h-9 w-24 animate-pulse rounded-lg bg-muted md:w-32" />
      <div className="size-9 animate-pulse rounded-full bg-muted" />
      <div className="size-9 animate-pulse rounded-full bg-muted" />
    </div>
  );
}
