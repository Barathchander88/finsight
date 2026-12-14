import type { Metadata } from "next";
import { Suspense } from "react";
import { BroadcastDraftActions, BroadcastForm } from "@/components/admin/broadcast-form";
import { fmtCount, fmtDateTime } from "@/components/admin/format";
import { AdminPageHeader, AdminSkeleton, EmptyNote } from "@/components/admin/stat";
import { Panel } from "@/components/dashboard/panel";
import { Badge } from "@/components/ui/badge";
import { requireAdminDb } from "@/lib/admin/dal";
import { pushConfigured } from "@/lib/push/send";
import { readProductSettings } from "@/lib/settings/product";
import { loadAudienceSizes, loadBroadcasts } from "@/services/admin";

export const metadata: Metadata = { title: "Announcements" };
// Sending to many phones can take a while.
export const maxDuration = 300;

export default function AdminNotificationsPage() {
  return (
    <>
      <AdminPageHeader
        title="Announcements"
        description="Send a message to everyone's FinSight inbox, and optionally to their phones. It arrives as a normal notification, once per person."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Announcements />
      </Suspense>
    </>
  );
}

async function Announcements() {
  const { db } = await requireAdminDb();
  const [broadcasts, audience, settings] = await Promise.all([loadBroadcasts(db), loadAudienceSizes(db), readProductSettings(db)]);
  const pushAvailable = pushConfigured() && !settings.pushPaused;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Panel title="New announcement" description="Saved as a draft first, so you can check it before it goes out.">
        <BroadcastForm audience={audience} pushAvailable={pushAvailable} />
      </Panel>
      <Panel title="Drafts and sent" description="Newest first.">
        {broadcasts.length === 0 ? (
          <EmptyNote>No announcements yet.</EmptyNote>
        ) : (
          <ul className="divide-y">
            {broadcasts.map((b) => (
              <li key={b.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{b.title}</p>
                    {b.body && <p className="mt-0.5 text-sm text-muted-foreground">{b.body}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {b.audience === "all" ? "Everyone" : "Finished setup"}
                      {b.sendPush ? " · inbox and phones" : " · inbox only"}
                      {b.link ? ` · opens ${b.link}` : ""}
                    </p>
                  </div>
                  {b.status === "sent" ? <Badge variant="secondary">Sent</Badge> : <Badge variant="outline">Draft</Badge>}
                </div>
                {b.status === "sent" ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {fmtDateTime(b.sentAt)} · {fmtCount(b.recipients)} {b.recipients === 1 ? "inbox" : "inboxes"}
                    {b.sendPush ? ` · ${fmtCount(b.pushed)} phone notifications` : ""}
                  </p>
                ) : (
                  <div className="mt-2">
                    <BroadcastDraftActions id={b.id} title={b.title} reach={b.audience === "all" ? audience.all : audience.onboarded} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
