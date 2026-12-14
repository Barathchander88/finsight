import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FeedbackNoteForm, FeedbackStatusSelect } from "@/components/admin/feedback-controls";
import { fmtCount, fmtDateTime } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote } from "@/components/admin/stat";
import { Badge } from "@/components/ui/badge";
import { requireAdminDb } from "@/lib/admin/dal";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES } from "@/lib/validation/admin";
import { loadEmails, loadFeedback, loadFeedbackCounts, loadFeedbackNotes } from "@/services/admin";

export const metadata: Metadata = { title: "Feedback" };

const FILTERS = [
  { value: "open", label: "Open" },
  { value: "new", label: "New" },
  { value: "triaged", label: "Looking into it" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
] as const;

export default function AdminFeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  return (
    <>
      <AdminPageHeader
        title="Feedback"
        description="Messages people sent from Settings → Feedback. They see their message and its status; your notes stay private."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Inbox({ searchParams }: { searchParams: PageProps<"/admin/feedback">["searchParams"] }) {
  const { db } = await requireAdminDb();
  const sp = await searchParams;
  const filter = FILTERS.some((f) => f.value === sp.status) ? (sp.status as string) : "open";
  const counts = await loadFeedbackCounts(db);
  const all = await loadFeedback(db, (FEEDBACK_STATUSES as readonly string[]).includes(filter) ? filter : null);
  const items = filter === "open" ? all.filter((f) => f.status === "new" || f.status === "triaged") : all;
  const [notes, emails] = await Promise.all([
    loadFeedbackNotes(
      db,
      items.map((i) => i.id),
    ),
    loadEmails(
      db,
      items.map((i) => i.userId),
    ),
  ]);
  const kindLabel = (k: string) => FEEDBACK_KINDS.find((x) => x.value === k)?.label ?? k;
  const countFor = (v: string) =>
    v === "open"
      ? (counts.new ?? 0) + (counts.triaged ?? 0)
      : v === "all"
        ? Object.values(counts).reduce((s, n) => s + n, 0)
        : (counts[v] ?? 0);

  return (
    <div className="space-y-4">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-1 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/feedback?status=${f.value}`}
            aria-current={f.value === filter ? "page" : undefined}
            className={
              f.value === filter
                ? "rounded-md bg-muted px-3 py-1.5 font-medium"
                : "rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted"
            }
          >
            {f.label} <span className="text-muted-foreground tabular-nums">{fmtCount(countFor(f.value))}</span>
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <EmptyNote>Nothing here. New feedback appears as soon as someone sends it.</EmptyNote>
      ) : (
        <ul className="space-y-3">
          {items.map((f) => (
            <li key={f.id} className="rounded-xl border bg-card p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge variant="outline">{kindLabel(f.kind)}</Badge>
                    <Link href={`/admin/users/${f.userId}`} className="font-medium break-all underline-offset-2 hover:underline">
                      {emails[f.userId] ?? "Account removed"}
                    </Link>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fmtDateTime(f.createdAt)}
                    {f.page ? ` · from ${f.page}` : ""}
                    {f.appVersion ? ` · release ${f.appVersion}` : ""}
                  </p>
                </div>
                <FeedbackStatusSelect id={f.id} status={f.status as "new" | "triaged" | "resolved" | "closed"} />
              </div>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-wrap">{f.message}</p>
              {(notes[f.id]?.length ?? 0) > 0 && (
                <ul className="mt-3 space-y-1.5 border-l-2 pl-3">
                  {notes[f.id]!.map((n, i) => (
                    <li key={i} className="text-[13px]">
                      <span className="text-muted-foreground">{fmtDateTime(n.createdAt)}:</span> {n.note}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3">
                <FeedbackNoteForm id={f.id} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
