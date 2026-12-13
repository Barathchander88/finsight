/**
 * FinSight releases, newest first. Adding an entry at the top is how a new
 * version is announced:
 *  - every open app compares its own version with /api/version and offers a
 *    "New version ready" pop-up (src/components/pwa/update-watcher.tsx);
 *  - each user gets one "What's new" notification in the bell, and on phones
 *    with notifications on, a push at the next scheduled check (sync.ts).
 * A deploy without a new entry (a small fix) reaches everyone silently the
 * next time the app is opened.
 *
 * version: YYYY.MM.DD, with .2, .3… for a second release on the same day.
 */
export interface Release {
  version: string;
  title: string;
  notes: readonly string[];
}

export const RELEASES: readonly Release[] = [
  {
    version: "2026.12.13",
    title: "Easier alerts and update notices",
    notes: [
      "FinSight now offers to turn on alerts the first time you open it, so bill reminders reach you even when the app is closed.",
      "When a new version is ready, you'll see a message like this one. Tap Update now to get it straight away.",
      "A new What's new page lists every update.",
    ],
  },
  {
    version: "2026.12.12",
    title: "Alerts when the app is closed",
    notes: [
      "Turn on notifications in Settings to get bill, budget, pay and goal alerts on your phone around 9 AM and 7 PM.",
      "Search works again, and the top bar fits on small phones.",
      "Settings → Your data has Reset this phone and Wipe my data.",
    ],
  },
];

export const CURRENT_RELEASE: Release = RELEASES[0]!;

/** Compares "2026.12.13" style versions; positive when a is newer than b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The bell notification announcing a release; dedupe_key makes it appear once per user. */
export function releaseNotification(release: Release = CURRENT_RELEASE) {
  return {
    kind: "system" as const,
    dedupeKey: `release:${release.version}`,
    title: `What's new in FinSight: ${release.title}`.slice(0, 140),
    body: release.notes.join(" ").slice(0, 1000),
    link: "/whats-new",
  };
}
