import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { fmtDateTime } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote } from "@/components/admin/stat";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdminDb } from "@/lib/admin/dal";
import { loadAdminAudit } from "@/services/admin";

export const metadata: Metadata = { title: "Admin log" };

const ACTION_LABELS: Record<string, string> = {
  "user.view": "Viewed a user's summary",
  "user.disable": "Blocked sign-in",
  "user.enable": "Restored sign-in",
  "feedback.status": "Changed feedback status",
  "feedback.note": "Added a feedback note",
  "broadcast.draft": "Saved an announcement draft",
  "broadcast.delete": "Deleted an announcement draft",
  "broadcast.send": "Sent an announcement",
  "settings.update": "Changed a setting",
};

export default function AdminAuditPage({ searchParams }: PageProps<"/admin/audit-logs">) {
  return (
    <>
      <AdminPageHeader
        title="Admin log"
        description="Every action taken in this panel, newest first. Entries can't be edited or removed, not even by the server."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <AuditList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function targetHref(type: string | null, id: string | null): string | null {
  if (!id) return null;
  if (type === "user") return `/admin/users/${id}`;
  if (type === "feedback") return "/admin/feedback?status=all";
  if (type === "broadcast") return "/admin/notifications";
  if (type === "setting") return "/admin/settings";
  return null;
}

async function AuditList({ searchParams }: { searchParams: PageProps<"/admin/audit-logs">["searchParams"] }) {
  const { db } = await requireAdminDb();
  const sp = await searchParams;
  const action = typeof sp.action === "string" && sp.action in ACTION_LABELS ? sp.action : null;
  const rows = await loadAdminAudit(db, action);

  return (
    <div className="space-y-4">
      <nav aria-label="Filter by action" className="flex flex-wrap gap-1 text-sm">
        <Link
          href="/admin/audit-logs"
          aria-current={!action ? "page" : undefined}
          className={
            !action ? "rounded-md bg-muted px-3 py-1.5 font-medium" : "rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted"
          }
        >
          All
        </Link>
        {Object.entries(ACTION_LABELS).map(([k, label]) => (
          <Link
            key={k}
            href={`/admin/audit-logs?action=${k}`}
            aria-current={k === action ? "page" : undefined}
            className={
              k === action ? "rounded-md bg-muted px-3 py-1.5 font-medium" : "rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted"
            }
          >
            {label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyNote>No admin actions recorded{action ? " of this kind" : ""} yet.</EmptyNote>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>About</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const href = targetHref(r.targetType, r.targetId);
                const details = Object.entries(r.details)
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join(", ");
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</TableCell>
                    <TableCell>{ACTION_LABELS[r.action] ?? r.action}</TableCell>
                    <TableCell className="max-w-56 truncate font-mono text-xs">
                      {href ? (
                        <Link href={href} className="underline-offset-2 hover:underline">
                          {r.targetType} {r.targetId}
                        </Link>
                      ) : (
                        [r.targetType, r.targetId].filter(Boolean).join(" ") || "—"
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{details || "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
