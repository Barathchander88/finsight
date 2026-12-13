import { describe, expect, it } from "vitest";
import { MAX_ASKS, PUSH_SETTINGS_LINK, readPromptMemory, shouldShowPrompt, SNOOZE_MS, snoozePrompt } from "@/lib/push/prompt";
import { compareVersions, CURRENT_RELEASE, RELEASES, releaseNotification } from "@/lib/releases";
import { GET } from "@/app/api/version/route";

// The notifications table's link rule (migration 2).
const LINK_RULE = /^\/[A-Za-z0-9/_?=&.-]*$/;

describe("releases", () => {
  it("lists releases newest first with unique, well-formed versions", () => {
    const versions = RELEASES.map((r) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const v of versions) expect(v).toMatch(/^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/);
    for (let i = 1; i < versions.length; i += 1) expect(compareVersions(versions[i - 1]!, versions[i]!)).toBeGreaterThan(0);
    expect(CURRENT_RELEASE).toBe(RELEASES[0]);
  });

  it("compares versions by number, not by text", () => {
    expect(compareVersions("2026.12.13", "2026.12.12")).toBeGreaterThan(0);
    expect(compareVersions("2026.12.12", "2026.12.13")).toBeLessThan(0);
    expect(compareVersions("2026.12.13.2", "2026.12.13")).toBeGreaterThan(0);
    expect(compareVersions("2027.01.02", "2026.12.31")).toBeGreaterThan(0);
    expect(compareVersions("2026.12.13", "2026.12.13")).toBe(0);
  });

  it("builds a bell notice that fits the notifications table and appears once per release", () => {
    for (const release of RELEASES) {
      const n = releaseNotification(release);
      expect(n.kind).toBe("system");
      expect(n.dedupeKey).toBe(`release:${release.version}`);
      expect(n.title.length).toBeGreaterThan(0);
      expect(n.title.length).toBeLessThanOrEqual(140);
      expect(n.body.length).toBeLessThanOrEqual(1000);
      expect(n.link).toMatch(LINK_RULE);
    }
  });

  it("serves the current version, never cached", async () => {
    const res = GET();
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ version: CURRENT_RELEASE.version, title: CURRENT_RELEASE.title, notes: CURRENT_RELEASE.notes });
  });
});

describe("notification pop-up timing", () => {
  const now = 1_700_000_000_000;

  it("shows on a phone that was never asked", () => {
    expect(shouldShowPrompt(readPromptMemory(null), now)).toBe(true);
  });

  it("waits 3 days after Maybe later, and stops after 3 times", () => {
    let memory = snoozePrompt(readPromptMemory(null), now);
    expect(shouldShowPrompt(memory, now + SNOOZE_MS - 1)).toBe(false);
    expect(shouldShowPrompt(memory, now + SNOOZE_MS)).toBe(true);
    for (let i = 1; i < MAX_ASKS; i += 1) memory = snoozePrompt(memory, now);
    expect(memory.asks).toBe(MAX_ASKS);
    expect(shouldShowPrompt(memory, now + 10 * SNOOZE_MS)).toBe(false);
  });

  it("survives what it reads back from storage, including junk", () => {
    const memory = snoozePrompt(readPromptMemory(null), now);
    expect(readPromptMemory(JSON.stringify(memory))).toEqual(memory);
    expect(readPromptMemory("not json")).toEqual({ asks: 0, nextAt: 0 });
    expect(readPromptMemory(JSON.stringify({ asks: -2, nextAt: "soon" }))).toEqual({ asks: 0, nextAt: 0 });
  });

  it("links the bell reminder to the switch with a link the table accepts", () => {
    expect(PUSH_SETTINGS_LINK).toMatch(LINK_RULE);
  });
});
