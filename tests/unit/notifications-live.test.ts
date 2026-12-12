import { describe, expect, it, vi } from "vitest";
import type { AppNotification } from "@/lib/data/rows";
import {
  CHIME_NOTES,
  type ChimeContext,
  MAX_NOTIFICATIONS,
  mergeNotifications,
  newUnreadArrivals,
  notificationFromRealtime,
  playChime,
  previewArrival,
  shouldSync,
  SYNC_INTERVAL_MS,
  SYNC_MIN_GAP_MS,
  soundEnabled,
  soundSetting,
} from "@/lib/notifications/live";

const n = (id: string, createdAt: string, read = false): AppNotification => ({
  id,
  kind: "bill_due",
  title: `Alert ${id}`,
  body: null,
  link: null,
  read,
  createdAt,
});

describe("shouldSync", () => {
  const now = 10_000_000;
  it("always syncs on mount and when it never synced", () => {
    expect(shouldSync("mount", now, now)).toBe(true);
    expect(shouldSync("focus", now, null)).toBe(true);
    expect(shouldSync("interval", now, null)).toBe(true);
  });
  it("throttles focus syncs to one per 2 minutes", () => {
    expect(shouldSync("focus", now, now - SYNC_MIN_GAP_MS + 1)).toBe(false);
    expect(shouldSync("focus", now, now - SYNC_MIN_GAP_MS)).toBe(true);
  });
  it("lets the 5-minute interval run even if the timer fires slightly early", () => {
    expect(shouldSync("interval", now, now - SYNC_INTERVAL_MS + 500)).toBe(true);
    expect(shouldSync("interval", now, now - SYNC_MIN_GAP_MS)).toBe(false);
  });
});

describe("mergeNotifications", () => {
  it("keeps one row per id, newest first", () => {
    const merged = mergeNotifications(
      [n("a", "2026-12-10T10:00:00Z"), n("b", "2026-12-11T09:00:00Z")],
      [n("c", "2026-12-11T10:00:00Z"), n("a", "2026-12-10T10:00:00Z")],
    );
    expect(merged.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
  it("never turns a read row back to unread", () => {
    expect(mergeNotifications([n("a", "2026-12-10T10:00:00Z", false)], [n("a", "2026-12-10T10:00:00Z", true)])[0]!.read).toBe(true);
    expect(mergeNotifications([n("a", "2026-12-10T10:00:00Z", true)], [n("a", "2026-12-10T10:00:00Z", false)])[0]!.read).toBe(true);
  });
  it("orders rows created at the same moment by id and caps the list", () => {
    const same = mergeNotifications([n("a", "2026-12-11T10:00:00Z"), n("b", "2026-12-11T10:00:00Z")], []);
    expect(same.map((x) => x.id)).toEqual(["b", "a"]);
    const many = Array.from({ length: MAX_NOTIFICATIONS + 5 }, (_, i) =>
      n(`id${String(i).padStart(3, "0")}`, `2026-12-11T10:${String(i % 60).padStart(2, "0")}:00Z`),
    );
    expect(mergeNotifications(many, [])).toHaveLength(MAX_NOTIFICATIONS);
  });
});

describe("newUnreadArrivals", () => {
  it("returns only unread rows not seen before", () => {
    const seen = new Set(["a"]);
    const next = [n("a", "2026-12-11T10:00:00Z"), n("b", "2026-12-11T10:01:00Z"), n("c", "2026-12-11T10:02:00Z", true)];
    expect(newUnreadArrivals(seen, next).map((x) => x.id)).toEqual(["b"]);
  });
});

describe("notificationFromRealtime", () => {
  it("maps a valid row and rejects anything else", () => {
    const row = {
      id: "11111111-1111-4111-8111-111111111111",
      kind: "import_completed",
      title: "Imported 12 transactions",
      body: null,
      link: "/transactions",
      read_at: null,
      created_at: "2026-12-11T10:00:00Z",
      user_id: "22222222-2222-4222-8222-222222222222",
    };
    expect(notificationFromRealtime(row)).toMatchObject({ id: row.id, read: false, link: "/transactions" });
    expect(notificationFromRealtime({ id: "not-a-uuid" })).toBeNull();
    expect(notificationFromRealtime(null)).toBeNull();
  });
});

describe("sound preference", () => {
  it("is on unless switched off", () => {
    expect(soundEnabled(null)).toBe(true);
    expect(soundEnabled("on")).toBe(true);
    expect(soundEnabled("off")).toBe(false);
    expect(soundSetting(true)).toBe("on");
    expect(soundSetting(false)).toBe("off");
  });
});

describe("playChime", () => {
  it("schedules two rising, short, quiet notes", () => {
    const param = () => ({ setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
    const oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; type: string }> = [];
    const gains: Array<ReturnType<typeof param>> = [];
    const ctx: ChimeContext = {
      currentTime: 5,
      destination: {},
      createOscillator: () => {
        const o = { type: "", frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
        oscillators.push(o);
        return o;
      },
      createGain: () => {
        const g = param();
        gains.push(g);
        return { gain: g, connect: vi.fn() };
      },
    };
    const notes = playChime(ctx);
    expect(notes).toHaveLength(CHIME_NOTES.length);
    expect(notes[1]!.frequency).toBeGreaterThan(notes[0]!.frequency);
    expect(notes[0]!.start).toBeGreaterThanOrEqual(5);
    expect(notes[1]!.start).toBeGreaterThan(notes[0]!.start);
    expect(Math.max(...notes.map((x) => x.stop)) - notes[0]!.start).toBeLessThan(1);
    expect(oscillators.every((o) => o.type === "sine" && o.start.mock.calls.length === 1 && o.stop.mock.calls.length === 1)).toBe(true);
    // Peak loudness stays low.
    for (const g of gains) expect(g.linearRampToValueAtTime.mock.calls[0]![0]).toBeLessThanOrEqual(0.2);
  });
});

describe("previewArrival", () => {
  it("is an unread sample alert with a valid id", () => {
    const a = previewArrival("2026-12-11T10:00:00Z");
    expect(a.read).toBe(false);
    expect(a.createdAt).toBe("2026-12-11T10:00:00Z");
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
