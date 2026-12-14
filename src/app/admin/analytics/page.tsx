import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CountChart } from "@/components/admin/count-chart";
import { FEATURE_LABELS, fmtCount, fmtDay, fmtShare, NOTIFICATION_KIND_LABELS, ONBOARDING_STEP_LABELS } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminDb } from "@/lib/admin/dal";
import { loadDailySeries, loadFeatureAdoption, loadKpis, loadNotificationStats, loadOnboardingFunnel } from "@/services/admin";

export const metadata: Metadata = { title: "Usage" };

const RANGES = [7, 30, 90] as const;

export default function AdminAnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  return (
    <>
      <AdminPageHeader
        title="Usage"
        description="How FinSight is used, from the records people keep. FinSight does not track page views, so every figure here is a count of real rows."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Analytics searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Analytics({ searchParams }: { searchParams: PageProps<"/admin/analytics">["searchParams"] }) {
  const { db } = await requireAdminDb();
  const sp = await searchParams;
  const requested = Number(typeof sp.days === "string" ? sp.days : 30);
  const days = (RANGES as readonly number[]).includes(requested) ? requested : 30;
  const [kpis, daily, adoption, funnel, notifications] = await Promise.all([
    loadKpis(db),
    loadDailySeries(db, days),
    loadFeatureAdoption(db),
    loadOnboardingFunnel(db),
    loadNotificationStats(db, days),
  ]);
  const funnelTotal = funnel.reduce((s, r) => s + r.users, 0);
  const funnelRows = [...funnel].sort((a, b) => (a.step === 0 ? 99 : a.step) - (b.step === 0 ? 99 : b.step));

  return (
    <div className="space-y-6">
      <nav aria-label="Time range" className="flex gap-1 text-sm">
        {RANGES.map((r) => (
          <Link
            key={r}
            href={`/admin/analytics?days=${r}`}
            aria-current={r === days ? "page" : undefined}
            className={
              r === days ? "rounded-md bg-muted px-3 py-1.5 font-medium" : "rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted"
            }
          >
            {r} days
          </Link>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Transactions added per day" description={`Every transaction row created, last ${days} days.`}>
          <CountChart
            title="Transactions added per day"
            summary={`Transaction rows created per day over the last ${days} days.`}
            rows={daily.map((r) => ({ label: fmtDay(r.day), value: r.transactionsAdded }))}
            seriesLabel="Transactions"
            color={2}
          />
        </Panel>
        <Panel title="Questions to the AI analyst per day" description="Count of questions only; their text is never shown.">
          <CountChart
            title="Questions to the AI analyst per day"
            summary={`User messages in ai_messages per day over the last ${days} days.`}
            rows={daily.map((r) => ({ label: fmtDay(r.day), value: r.aiQuestions }))}
            seriesLabel="Questions"
            color={3}
          />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Who uses each area" description="People with at least one record in that area, out of everyone with an account.">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Area</TableHead>
                <TableHead numeric>People</TableHead>
                <TableHead numeric>Share</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...adoption]
                .sort((a, b) => b.users - a.users)
                .map((r) => (
                  <TableRow key={r.feature}>
                    <TableCell>{FEATURE_LABELS[r.feature] ?? r.feature}</TableCell>
                    <TableCell numeric>{fmtCount(r.users)}</TableCell>
                    <TableCell numeric>{fmtShare(r.users, kpis.usersTotal)}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </Panel>

        <Panel title="Where people are in setup" description="Each account's current setup step, from profiles.">
          {funnelTotal === 0 ? (
            <EmptyNote>No profiles yet.</EmptyNote>
          ) : (
            <CountChart
              title="Where people are in setup"
              summary={`${fmtCount(funnelTotal)} profiles by their current setup step.`}
              rows={funnelRows.map((r) => ({ label: ONBOARDING_STEP_LABELS[r.step] ?? `Step ${r.step}`, value: r.users }))}
              seriesLabel="People"
              xLabel="Setup step"
              color={0}
            />
          )}
        </Panel>
      </div>

      <Panel title="Notifications" description={`Alerts created in the last ${days} days and how many were opened.`}>
        {notifications.length === 0 ? (
          <EmptyNote>No notifications in this period.</EmptyNote>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kind</TableHead>
                <TableHead numeric>Created</TableHead>
                <TableHead numeric>Read</TableHead>
                <TableHead numeric>Read rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {notifications.map((r) => (
                <TableRow key={r.kind}>
                  <TableCell>{NOTIFICATION_KIND_LABELS[r.kind] ?? r.kind}</TableCell>
                  <TableCell numeric>{fmtCount(r.created)}</TableCell>
                  <TableCell numeric>{fmtCount(r.read)}</TableCell>
                  <TableCell numeric>{fmtShare(r.read, r.created)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
