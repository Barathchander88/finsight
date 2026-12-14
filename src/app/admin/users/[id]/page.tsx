import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FEATURE_LABELS, fmtCount, fmtDate, fmtDateTime, ONBOARDING_STEP_LABELS } from "@/components/admin/format";
import { AdminSkeleton } from "@/components/admin/stat";
import { UserAccessButton } from "@/components/admin/user-access-button";
import { Panel } from "@/components/dashboard/panel";
import { recordAdminAction, requireAdminDb } from "@/lib/admin/dal";
import { uuidSchema } from "@/lib/validation/admin";
import { loadUserSummary } from "@/services/admin";

export const metadata: Metadata = { title: "User" };

export default function AdminUserPage({ params }: PageProps<"/admin/users/[id]">) {
  return (
    <>
      <Link href="/admin/users" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        All users
      </Link>
      <Suspense fallback={<AdminSkeleton />}>
        <UserSummary params={params} />
      </Suspense>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

async function UserSummary({ params }: { params: PageProps<"/admin/users/[id]">["params"] }) {
  const { admin, db } = await requireAdminDb();
  const { id } = await params;
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) notFound();
  const user = await loadUserSummary(db, parsed.data);
  if (!user) notFound();
  // Every look at one person's summary is on the record.
  await recordAdminAction(db, admin.id, "user.view", { type: "user", id: user.userId });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight break-all">{user.email ?? "(no email)"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {user.fullName ? `${user.fullName} · ` : ""}joined {fmtDate(user.createdAt)}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Account" description="Sign-in and setup status.">
          <dl>
            <Row label="Email confirmed">{user.emailConfirmed ? "Yes" : "No"}</Row>
            <Row label="Last sign-in">{fmtDateTime(user.lastSignInAt)}</Row>
            <Row label="Last change to their records">{fmtDateTime(user.lastActiveAt)}</Row>
            <Row label="Setup">
              {user.onboardedAt
                ? `Finished ${fmtDate(user.onboardedAt)}`
                : user.onboardingStep
                  ? ONBOARDING_STEP_LABELS[user.onboardingStep]
                  : "—"}
            </Row>
            <Row label="AI analysis">{user.aiEnabled ? "On" : "Off"}</Row>
            <Row label="Phones with notifications on">{fmtCount(user.devices.push)}</Row>
            <Row label="Phones with app lock">{fmtCount(user.devices.pin)}</Row>
            <Row label="Sign-in">{user.bannedUntil ? "Blocked" : "Allowed"}</Row>
          </dl>
        </Panel>
        <Panel title="Records they keep" description="How many, never what. Amounts and details stay private.">
          <dl>
            {Object.entries(user.records).map(([k, v]) => (
              <Row key={k} label={FEATURE_LABELS[k] ?? k}>
                {fmtCount(v)}
              </Row>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel
        title="Sign-in access"
        description="Blocking sign-in keeps their records exactly as they are. The change is written to the admin log."
      >
        <UserAccessButton userId={user.userId} email={user.email} disabled={Boolean(user.bannedUntil)} isSelf={user.userId === admin.id} />
      </Panel>
    </div>
  );
}
