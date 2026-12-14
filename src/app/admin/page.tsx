import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CountChart } from "@/components/admin/count-chart";
import { fmtCount, fmtDateTime, fmtDay, fmtShare } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, Stat } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { requireAdminDb } from "@/lib/admin/dal";
import { CURRENT_RELEASE } from "@/lib/releases";
import { loadCronRuns, loadDailySeries, loadFeedbackCounts, loadKpis } from "@/services/admin";

export const metadata: Metadata = { title: "Dashboard" };

export default function AdminDashboardPage() {
  return (
    <>
      <AdminPageHeader
        title="Dashboard"
        description="Who uses FinSight and how it is running. Counts and dates only: nobody's money records are shown here."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const { db } = await requireAdminDb();
  const [kpis, daily, feedback, runs] = await Promise.all([
    loadKpis(db),
    loadDailySeries(db, 30),
    loadFeedbackCounts(db).catch(() => null),
    loadCronRuns(db).catch(() => null),
  ]);
  const lastRun = runs?.[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="People with an account"
          value={fmtCount(kpis.usersTotal)}
          detail={`${fmtCount(kpis.signups7d)} joined in 7 days`}
          source="auth.users, all rows"
        />
        <Stat
          label="Finished setting up"
          value={fmtCount(kpis.onboarded)}
          detail={`${fmtShare(kpis.onboarded, kpis.usersTotal)} of accounts`}
          source="profiles with onboarding_completed_at set"
        />
        <Stat
          label="Active in the last 7 days"
          value={fmtCount(kpis.active7d)}
          detail={`${fmtCount(kpis.active30d)} in 30 days`}
          source="distinct users with a change in audit_logs"
        />
        <Stat
          label="Open feedback"
          value={feedback ? fmtCount((feedback.new ?? 0) + (feedback.triaged ?? 0)) : "—"}
          detail={feedback ? `${fmtCount(feedback.new ?? 0)} new` : "Feedback table not set up yet"}
          source="feedback with status new or triaged"
        />
        <Stat
          label="Phone notifications on"
          value={fmtCount(kpis.pushUsers)}
          detail={`${fmtShare(kpis.pushUsers, kpis.usersTotal)} of accounts`}
          source="distinct users in push_subscriptions"
        />
        <Stat
          label="App lock (PIN) on"
          value={fmtCount(kpis.pinUsers)}
          detail={`${fmtShare(kpis.pinUsers, kpis.usersTotal)} of accounts`}
          source="distinct users in device_pins"
        />
        <Stat label="AI analysis switched on" value={fmtCount(kpis.aiEnabledUsers)} source="profiles with ai_enabled" />
        <Stat
          label="Last reminder run"
          value={lastRun ? (lastRun.ok ? "OK" : lastRun.ok === false ? "Failed" : "Running") : "—"}
          detail={lastRun ? fmtDateTime(lastRun.startedAt) : runs ? "No runs recorded yet" : "Run history not set up yet"}
          source="latest row in cron_runs"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="New accounts per day" description="Last 30 days, India time.">
          <CountChart
            title="New accounts per day"
            summary={`${fmtCount(daily.reduce((s, r) => s + r.signups, 0))} accounts created in the last 30 days.`}
            rows={daily.map((r) => ({ label: fmtDay(r.day), value: r.signups }))}
            seriesLabel="New accounts"
            color={0}
          />
        </Panel>
        <Panel title="Active people per day" description="People who changed at least one record that day.">
          <CountChart
            title="Active people per day"
            summary="Distinct people with a change recorded in audit_logs each day, last 30 days."
            rows={daily.map((r) => ({ label: fmtDay(r.day), value: r.activeUsers }))}
            seriesLabel="Active people"
            color={1}
          />
        </Panel>
      </div>

      <p className="text-xs text-muted-foreground">
        Figures as of {fmtDateTime(kpis.generatedAt)} · release {CURRENT_RELEASE.version}.{" "}
        <Link href="/admin/analytics" className="underline underline-offset-2 hover:text-foreground">
          More usage figures
        </Link>
      </p>
    </div>
  );
}
