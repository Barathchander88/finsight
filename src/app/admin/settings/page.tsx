import type { Metadata } from "next";
import { Suspense } from "react";
import { BannerForm, SettingsSwitches } from "@/components/admin/settings-form";
import { AdminPageHeader, AdminSkeleton } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { requireAdminDb } from "@/lib/admin/dal";
import { readProductSettings } from "@/lib/settings/product";

export const metadata: Metadata = { title: "Settings" };

export default function AdminSettingsPage() {
  return (
    <>
      <AdminPageHeader
        title="Settings"
        description="App-wide switches. Each change is written to the admin log and takes effect within a minute. If these can't be read, FinSight behaves as it always has."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const { db } = await requireAdminDb();
  const settings = await readProductSettings(db);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Switches">
        <SettingsSwitches settings={settings} />
      </Panel>
      <Panel title="Banner" description="A short message shown above every page of the app, for example planned maintenance.">
        <BannerForm banner={settings.announcementBanner} />
      </Panel>
    </div>
  );
}
