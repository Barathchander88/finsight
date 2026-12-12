/**
 * What a phone shows for new FinSight alerts. Pure, so it is unit tested.
 * A push carries only a short title, a body and a FinSight path: no account
 * numbers, and nothing the app wouldn't show on the lock screen anyway.
 */
export interface PushPayload {
  title: string;
  body: string;
  /** Path inside FinSight to open when the notification is tapped. */
  url: string;
  /** Same tag replaces an older notification instead of stacking. */
  tag: string;
}

export interface AlertForPush {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
}

/** At most this many separate notifications per run; more become one summary. */
export const MAX_SEPARATE = 3;

const SAFE_PATH = /^\/[A-Za-z0-9/_?=&.-]*$/;

export function pushPathFor(link: string | null | undefined): string {
  return link && SAFE_PATH.test(link) && !link.startsWith("//") ? link : "/overview";
}

export function payloadsFor(alerts: readonly AlertForPush[]): PushPayload[] {
  if (alerts.length === 0) return [];
  if (alerts.length <= MAX_SEPARATE) {
    return alerts.map((a) => ({
      title: a.title.slice(0, 120),
      body: (a.body ?? "").slice(0, 240),
      url: pushPathFor(a.link),
      tag: `finsight-${a.id}`,
    }));
  }
  const first = alerts.slice(0, 2).map((a) => a.title);
  const rest = alerts.length - first.length;
  return [
    {
      title: `${alerts.length} new FinSight alerts`,
      body: `${first.join(" · ")} and ${rest} more`.slice(0, 240),
      url: "/overview",
      tag: "finsight-summary",
    },
  ];
}

/** The test push sent from Settings. */
export function testPayload(): PushPayload {
  return {
    title: "FinSight notifications are on",
    body: "Bill reminders and budget alerts will reach this phone, even with the app closed.",
    url: "/settings",
    tag: "finsight-test",
  };
}
