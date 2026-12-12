/**
 * Live notifications: pure helpers behind the bell. They merge rows arriving
 * from Supabase Realtime with the server-rendered list, decide which rows are
 * new arrivals (for the chime and the system notification), pace the reminder
 * sync, and schedule the chime itself on a Web Audio context. No network, no
 * audio files. See docs/SECURITY.md (Notifications).
 */
import { type AppNotification, notificationFromRow } from "@/lib/data/rows";

/** Focus / tab-visible syncs run at most this often. */
export const SYNC_MIN_GAP_MS = 2 * 60 * 1000;
/** While the tab is visible, sync this often. */
export const SYNC_INTERVAL_MS = 5 * 60 * 1000;
/** The bell keeps at most this many rows. */
export const MAX_NOTIFICATIONS = 50;
/** localStorage key for the chime preference ("off" mutes; anything else plays). */
export const SOUND_KEY = "finsight:notification-sound";

export type SyncReason = "mount" | "focus" | "interval";

/**
 * Whether a reminder sync should run now. The first sync on mount always runs;
 * focus and the interval are throttled so switching tabs doesn't hammer the server.
 */
export function shouldSync(reason: SyncReason, now: number, lastSyncAt: number | null): boolean {
  if (reason === "mount" || lastSyncAt === null) return true;
  const gap = now - lastSyncAt;
  return reason === "focus" ? gap >= SYNC_MIN_GAP_MS : gap >= SYNC_INTERVAL_MS - 1000;
}

/**
 * Server rows merged with live rows: one entry per id, newest first, capped.
 * A row read anywhere stays read (read_at never goes back to null).
 */
export function mergeNotifications(server: readonly AppNotification[], live: readonly AppNotification[]): AppNotification[] {
  const byId = new Map<string, AppNotification>();
  for (const n of live) byId.set(n.id, n);
  for (const n of server) {
    const other = byId.get(n.id);
    byId.set(n.id, other ? { ...n, read: n.read || other.read } : n);
  }
  return [...byId.values()]
    .sort((a, b) => (a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)))
    .slice(0, MAX_NOTIFICATIONS);
}

/** Unread rows in `next` that weren't seen before: these get the chime. */
export function newUnreadArrivals(seenIds: ReadonlySet<string>, next: readonly AppNotification[]): AppNotification[] {
  return next.filter((n) => !n.read && !seenIds.has(n.id));
}

/** A Realtime payload row as an AppNotification, or null if it isn't a valid row. */
export function notificationFromRealtime(row: unknown): AppNotification | null {
  try {
    return notificationFromRow(row);
  } catch {
    return null;
  }
}

/** The chime plays unless the user switched it off. */
export function soundEnabled(stored: string | null): boolean {
  return stored !== "off";
}

export function soundSetting(on: boolean): string {
  return on ? "on" : "off";
}

/** The parts of AudioContext the chime uses (so tests can pass a fake). */
export interface ChimeContext {
  currentTime: number;
  destination: unknown;
  createOscillator(): {
    type: string;
    frequency: { setValueAtTime(value: number, time: number): unknown };
    connect(node: unknown): unknown;
    start(time: number): void;
    stop(time: number): void;
  };
  createGain(): {
    gain: {
      setValueAtTime(value: number, time: number): unknown;
      linearRampToValueAtTime(value: number, time: number): unknown;
      exponentialRampToValueAtTime(value: number, time: number): unknown;
    };
    connect(node: unknown): unknown;
  };
}

/** Two soft sine notes, E5 then A5: short, rising, not alarming. */
export const CHIME_NOTES = [
  { frequency: 659.25, offset: 0, duration: 0.32 },
  { frequency: 880, offset: 0.13, duration: 0.42 },
] as const;
const PEAK_GAIN = 0.12;

/** Schedules the chime on `ctx` and returns when each note starts and stops. */
export function playChime(ctx: ChimeContext): Array<{ frequency: number; start: number; stop: number }> {
  const t0 = ctx.currentTime + 0.01;
  return CHIME_NOTES.map((note) => {
    const start = t0 + note.offset;
    const stop = start + note.duration;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(note.frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(PEAK_GAIN, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, stop);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(stop + 0.02);
    return { frequency: note.frequency, start, stop };
  });
}

/** The demo alert /preview shows a few seconds after load, so the chime can be tried. */
export function previewArrival(nowIso: string): AppNotification {
  return {
    id: "00000000-0000-4000-8000-000000000de0",
    kind: "bill_due",
    title: "Netflix ₹649 is due tomorrow",
    body: "Sample alert: this is how a new reminder arrives, instantly and with a chime. Nothing is saved in the preview.",
    link: null,
    read: false,
    createdAt: nowIso,
  };
}
