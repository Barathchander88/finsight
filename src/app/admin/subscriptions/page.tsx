import type { Metadata } from "next";
import { Suspense } from "react";
import { fmtCount } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, Stat } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { requireAdminDb } from "@/lib/admin/dal";
import { loadKpis } from "@/services/admin";

export const metadata: Metadata = { title: "Subscriptions" };

export default function AdminSubscriptionsPage() {
  return (
    <>
      <AdminPageHeader
        title="Subscriptions"
        description="FinSight has no paid plans yet. This page shows the real picture today and what is ready for later."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Subscriptions />
      </Suspense>
    </>
  );
}

async function Subscriptions() {
  const { db } = await requireAdminDb();
  const kpis = await loadKpis(db);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat
          label="On the free plan"
          value={fmtCount(kpis.usersTotal)}
          detail="Everyone, as there are no paid plans"
          source="auth.users, all rows"
        />
        <Stat label="Paying subscribers" value="0" detail="No payment provider is connected" source="no subscription table exists yet" />
        <Stat label="Revenue" value="None" detail="Nothing is charged" source="no payment provider is connected" />
      </div>
      <Panel title="When paid plans arrive" description="Designed, not built, so no empty tables sit in the database.">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>
            <span className="text-foreground">plans</span>: code, name and limits (for example how many accounts or imports a plan allows).
          </li>
          <li>
            <span className="text-foreground">subscriptions</span>: one row per user with plan, status, payment provider, the
            provider&apos;s reference and when the period ends. Users could read their own row; only the server could change it, from the
            provider&apos;s signed webhook.
          </li>
          <li>Card details would never reach FinSight: the payment provider keeps them.</li>
          <li>This page would then list plans, subscriber counts and renewals from those tables.</li>
        </ul>
      </Panel>
    </div>
  );
}
