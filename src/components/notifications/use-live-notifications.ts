"use client";

/**
 * The bell's live behaviour:
 * - Realtime: new and updated notification rows arrive over Supabase Realtime
 *   (postgres_changes; RLS limits them to the signed-in user).
 * - Reminders: the sync action runs on mount, when the tab regains focus (at
 *   most every 2 minutes) and every 5 minutes while visible.
 * - Alerting: a new unread row plays a short chime (unless muted) and, if the
 *   tab is hidden and the user allowed it, shows a system notification.
 * Preview mode never connects; it shows one sample alert after a few seconds.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { syncNotificationsAction } from "@/actions/notifications";
import type { AppNotification } from "@/lib/data/rows";
import {
  type ChimeContext,
  mergeNotifications,
  newUnreadArrivals,
  notificationFromRealtime,
  playChime,
  previewArrival,
  SOUND_KEY,
  shouldSync,
  SYNC_INTERVAL_MS,
  type SyncReason,
  soundEnabled,
  soundSetting,
} from "@/lib/notifications/live";
import { createClient } from "@/lib/supabase/client";

const PREVIEW_SHOWN_KEY = "finsight:preview-alert-shown";
const PREVIEW_DELAY_MS = 6000;

type Permission = NotificationPermission | "unsupported";

// One audio context per tab, created and resumed on the first tap or key press
// (browsers block sound until the user has interacted with the page).
let audio: AudioContext | null = null;
function unlockAudio() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
}

function readSound(): boolean {
  try {
    return soundEnabled(localStorage.getItem(SOUND_KEY));
  } catch {
    return true;
  }
}

function readPermission(): Permission {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

export function useLiveNotifications(server: AppNotification[], preview: boolean) {
  const router = useRouter();
  const [live, setLive] = useState<AppNotification[]>([]);
  const [soundOn, setSoundOn] = useState<boolean>(() => (typeof window === "undefined" ? true : readSound()));
  const [permission, setPermission] = useState<Permission>(() => readPermission());
  const notifications = useMemo(() => mergeNotifications(server, live), [server, live]);

  const soundRef = useRef(soundOn);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  // Unlock audio on the first interaction anywhere on the page.
  useEffect(() => {
    const onFirst = () => unlockAudio();
    window.addEventListener("pointerdown", onFirst, { once: true });
    window.addEventListener("keydown", onFirst, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onFirst);
      window.removeEventListener("keydown", onFirst);
    };
  }, []);

  // Chime + system notification for rows not seen before (first render only seeds).
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const arrivals = newUnreadArrivals(seen.current, notifications);
    for (const n of notifications) seen.current.add(n.id);
    if (arrivals.length === 0) return;
    if (soundRef.current && audio && audio.state === "running") playChime(audio as unknown as ChimeContext);
    if (document.visibilityState === "hidden" && readPermission() === "granted") {
      for (const n of arrivals.slice(0, 3)) {
        try {
          new Notification(n.title, { body: n.body ?? undefined, tag: n.id });
        } catch {
          // Some browsers only allow notifications from a service worker; the bell still updates.
        }
      }
    }
  }, [notifications]);

  // Reminder sync: on mount, on focus (throttled) and on an interval while visible.
  const lastSync = useRef<number | null>(null);
  const running = useRef(false);
  const sync = useCallback(
    (reason: SyncReason) => {
      if (preview || running.current) return;
      if (reason !== "mount" && document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!shouldSync(reason, now, lastSync.current)) return;
      lastSync.current = now;
      running.current = true;
      void syncNotificationsAction()
        .then((r) => {
          if (r.ok && (r.data?.added ?? 0) > 0) router.refresh();
        })
        .finally(() => {
          running.current = false;
        });
    },
    [preview, router],
  );
  useEffect(() => {
    if (preview) return;
    sync("mount");
    const onFocus = () => sync("focus");
    const onVisible = () => document.visibilityState === "visible" && sync("focus");
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => sync("interval"), SYNC_INTERVAL_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [preview, sync]);

  // Realtime: new rows and read-state changes for this user's notifications.
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
    } catch {
      return; // Supabase isn't configured: the sync above still works on refresh.
    }
    const client = supabase;
    void client.auth.getSession().then(({ data }) => {
      const userId = data.session?.user.id;
      if (cancelled || !userId) return;
      const onRow = (row: unknown) => {
        const n = notificationFromRealtime(row);
        if (n) setLive((prev) => mergeNotifications([n], prev));
      };
      channel = client
        .channel(`notifications:${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (p) =>
          onRow(p.new),
        )
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (p) =>
          onRow(p.new),
        )
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [preview]);

  // Preview: one sample alert a few seconds after the first visit in this tab.
  useEffect(() => {
    if (!preview) return;
    try {
      if (sessionStorage.getItem(PREVIEW_SHOWN_KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(PREVIEW_SHOWN_KEY, "1");
      } catch {
        // Private mode: show it anyway.
      }
      setLive((prev) => mergeNotifications([previewArrival(new Date().toISOString())], prev));
    }, PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [preview]);

  /** Shows rows as read straight away; the server action confirms it. */
  const markReadLocally = useCallback(
    (ids: readonly string[]) => {
      const set = new Set(ids);
      setLive((prev) =>
        mergeNotifications(
          notifications.filter((n) => set.has(n.id)).map((n) => ({ ...n, read: true })),
          prev,
        ),
      );
    },
    [notifications],
  );

  const toggleSound = useCallback(() => {
    unlockAudio();
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY, soundSetting(next));
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    // A sample when switching on, so the user hears what it sounds like.
    if (next && audio) playChime(audio as unknown as ChimeContext);
  }, []);

  const requestPermission = useCallback(async () => {
    if (!("Notification" in window)) return;
    unlockAudio();
    setPermission(await Notification.requestPermission());
  }, []);

  return { notifications, soundOn, toggleSound, permission, requestPermission, markReadLocally };
}
