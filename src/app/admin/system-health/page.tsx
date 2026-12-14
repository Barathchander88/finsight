import type { Metadata } from "next";
import { Suspense } from "react";
import { fmtCount, fmtDateTime, fmtDay } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote, Stat } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminDb } from "@/lib/admin/dal";
import { CURRENT_RELEASE } from "@/lib/releases";
import { readProductSettings } from "@/lib/settings/product";
import { type CronRunRow, type ErrorRow, loadAppErrors, loadCronRuns, loadMigrationVersion } from "@/services/admin";

export const metadata: Metadata = { title: "System health" };

/** Names only: whether each server setting is present, never its value. */
const ENV_CHECKS = [
  { name: "NEXT_PUBLIC_SUPABASE_URL", purpose: "Database address", required: true },
  { name: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", purpose: "Database public key", required: true },
  { name: "SUPABASE_SECRET_KEY", purpose: "Server key (reminders, admin, account deletion)", required: true },
  { name: "CRON_SECRET", purpose: "Lets the scheduler run reminders", required: true },
  { name: "FINSIGHT_UNLOCK_SECRET", purpose: "App lock (PIN) signing", required: true },
  { name: "NEXT_PUBLIC_VAPID_PUBLIC_KEY", purpose: "Phone notifications (public)", required: false },
  { name: "VAPID_PRIVATE_KEY", purpose: "Phone notifications (signing)", required: false },
  { name: "ANTHROPIC_API_KEY", purpose: "AI analyst (billed when used)", required: false },
  { name: "FINSIGHT_AI_ENABLED", purpose: "AI analyst switch", required: false },
  { name: "FINSIGHT_ADMIN_USER_IDS", purpose: "Who can open this panel", required: true },
] as const;

export default function AdminSystemHealthPage() {
  return (
    <>
      <AdminPageHeader
        title="System health"
        description="Scheduled reminder runs, server errors and configuration. No personal data is stored for any of these."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Health />
      </Suspense>
    </>
  );
}

async function Health() {
  const { db } = await requireAdminDb();
  const [runs, errors, migration, settings] = await Promise.all([
    loadCronRuns(db).catch(() => null as CronRunRow[] | null),
    loadAppErrors(db, 14).catch(() => null as ErrorRow[] | null),
    loadMigrationVersion(db),
    readProductSettings(db),
  ]);
  const lastRun = runs?.[0] ?? null;
  const errorTotal = errors?.reduce((s, e) => s + e.occurrences, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Release"
          value={CURRENT_RELEASE.version}
          detail={CURRENT_RELEASE.title}
          source="src/lib/releases.ts (also /api/version)"
        />
        <Stat
          label="Database version"
          value={migration ?? "—"}
          detail="Newest applied migration"
          source="supabase_migrations.schema_migrations"
        />
        <Stat
          label="Last reminder run"
          value={lastRun ? (lastRun.ok ? "OK" : lastRun.ok === false ? "Failed" : "Running") : "—"}
          detail={lastRun ? fmtDateTime(lastRun.startedAt) : runs ? "No runs recorded yet" : "Run history not set up yet"}
          source="latest row in cron_runs"
        />
        <Stat
          label="Server errors, 14 days"
          value={errors ? fmtCount(errorTotal) : "—"}
          detail={errors ? undefined : "Error counts not set up yet"}
          source="sum of app_errors.occurrences"
        />
      </div>

      <Panel title="Reminder runs" description="The scheduler runs at 09:00 and 19:00 India time. Totals only.">
        {!runs || runs.length === 0 ? (
          <EmptyNote>
            {runs ? "No runs recorded yet. The next scheduled run will appear here." : "The run history table isn't set up yet."}
          </EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Started</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead numeric>People</TableHead>
                  <TableHead numeric>Alerts</TableHead>
                  <TableHead numeric>Pushes</TableHead>
                  <TableHead numeric>Failures</TableHead>
                  <TableHead numeric>Took</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{fmtDateTime(r.startedAt)}</TableCell>
                    <TableCell>
                      {r.ok ? (
                        <Badge variant="secondary">OK</Badge>
                      ) : r.ok === false ? (
                        <Badge variant="destructive">{r.errorCode ?? "Failed"}</Badge>
                      ) : (
                        <Badge variant="outline">Unfinished</Badge>
                      )}
                    </TableCell>
                    <TableCell numeric>{fmtCount(r.users)}</TableCell>
                    <TableCell numeric>{fmtCount(r.alerts)}</TableCell>
                    <TableCell numeric>{fmtCount(r.pushes)}</TableCell>
                    <TableCell numeric>{fmtCount(r.failures)}</TableCell>
                    <TableCell numeric>
                      {r.finishedAt ? `${Math.max(0, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000))} s` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      <Panel title="Server errors" description="Counted per day, page and error type. The full log is in Vercel's runtime logs.">
        {!errors || errors.length === 0 ? (
          <EmptyNote>{errors ? "No server errors in the last 14 days." : "The error count table isn't set up yet."}</EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  <TableHead>Page or route</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead numeric>Times</TableHead>
                  <TableHead>Last seen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errors.map((e) => (
                  <TableRow key={`${e.day}|${e.route}|${e.name}`}>
                    <TableCell className="whitespace-nowrap">{fmtDay(e.day)}</TableCell>
                    <TableCell className="font-mono text-xs">{e.route}</TableCell>
                    <TableCell>{e.name}</TableCell>
                    <TableCell numeric>{fmtCount(e.occurrences)}</TableCell>
                    <TableCell className="whitespace-nowrap">{fmtDateTime(e.lastSeenAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Server settings" description="Whether each one is set. Values are never shown.">
          <ul className="divide-y text-sm">
            {ENV_CHECKS.map((c) => {
              const set = Boolean(process.env[c.name]?.trim());
              return (
                <li key={c.name} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-mono text-xs break-all">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.purpose}</span>
                  </span>
                  {set ? (
                    <Badge variant="secondary">Set</Badge>
                  ) : (
                    <Badge variant={c.required ? "destructive" : "outline"}>{c.required ? "Missing" : "Not set"}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="Switches in effect" description="Changed in Admin → Settings.">
          <ul className="divide-y text-sm">
            <li className="flex justify-between py-2">
              <span>New sign-ups</span>
              <span className="font-medium">{settings.signupsOpen ? "Open" : "Closed"}</span>
            </li>
            <li className="flex justify-between py-2">
              <span>AI analyst</span>
              <span className="font-medium">{settings.aiPaused ? "Paused" : "Not paused"}</span>
            </li>
            <li className="flex justify-between py-2">
              <span>Phone notifications</span>
              <span className="font-medium">{settings.pushPaused ? "Paused" : "Not paused"}</span>
            </li>
            <li className="flex justify-between py-2">
              <span>Banner</span>
              <span className="font-medium">{settings.announcementBanner.enabled ? "Showing" : "Off"}</span>
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
