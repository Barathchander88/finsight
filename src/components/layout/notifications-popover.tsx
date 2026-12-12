"use client";

import { Bell, BellOff, BellRing, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { markNotificationReadAction } from "@/actions/notifications";
import { markNotificationsReadAction } from "@/actions/profile";
import { useLiveNotifications } from "@/components/notifications/use-live-notifications";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AppNotification } from "@/lib/data/rows";
import { cn } from "@/lib/utils";

export function NotificationsPopover({ notifications: server, preview = false }: { notifications: AppNotification[]; preview?: boolean }) {
  const { notifications, soundOn, toggleSound, permission, requestPermission, markReadLocally } = useLiveNotifications(server, preview);
  const unread = notifications.filter((n) => !n.read).length;
  const [pending, startTransition] = useTransition();

  const open = (n: AppNotification) => {
    if (n.read) return;
    markReadLocally([n.id]);
    if (!preview) startTransition(async () => void (await markNotificationReadAction(n.id)));
  };
  const markAll = () => {
    markReadLocally(notifications.filter((n) => !n.read).map((n) => n.id));
    if (!preview) startTransition(async () => void (await markNotificationsReadAction()));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-9"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-expense text-[10px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
          <div className="flex items-center gap-3">
            {unread > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={markAll}
                className="text-xs font-medium text-invest hover:underline disabled:opacity-50"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundOn}
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {soundOn ? <Volume2 className="size-3.5" aria-hidden /> : <VolumeX className="size-3.5" aria-hidden />}
              {soundOn ? "Sound on" : "Sound off"}
            </button>
          </div>
        </div>
        {permission === "default" && (
          <div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-2.5">
            <p className="text-xs text-muted-foreground">Get alerts even when this tab is in the background.</p>
            <button
              type="button"
              onClick={() => void requestPermission()}
              className="flex shrink-0 items-center gap-1 text-xs font-medium text-invest hover:underline"
            >
              <BellRing className="size-3.5" aria-hidden />
              Allow notifications
            </button>
          </div>
        )}
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <BellOff className="size-5 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">Bill reminders, salary alerts and budget warnings will appear here.</p>
          </div>
        ) : (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {notifications.map((n) => {
              const body = (
                <div className={cn("px-4 py-3 text-sm", !n.read && "bg-accent/40")}>
                  <p className="font-medium">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
                </div>
              );
              return (
                <li key={n.id}>
                  {n.link ? (
                    <Link href={n.link} onClick={() => open(n)}>
                      {body}
                    </Link>
                  ) : (
                    <button type="button" className="w-full text-left" onClick={() => open(n)}>
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
