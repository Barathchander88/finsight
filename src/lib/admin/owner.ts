/**
 * Who may open /admin. The owner list is a server-only env var holding
 * Supabase user ids (UUIDs, not emails: an email can change, an id cannot):
 *
 *   FINSIGHT_ADMIN_USER_IDS=1b2c…-…,another-id
 *
 * Fails closed: unset, empty or malformed values mean nobody is an admin.
 * Pure (no server imports) so the proxy and unit tests can use it.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const ADMIN_PREFIX = "/admin";

export function parseAdminIds(raw: string | undefined | null): ReadonlySet<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => UUID.test(s)),
  );
}

export function isAdminId(
  userId: string | null | undefined,
  raw: string | undefined | null = process.env.FINSIGHT_ADMIN_USER_IDS,
): boolean {
  if (!userId) return false;
  return parseAdminIds(raw).has(userId.toLowerCase());
}

/**
 * The proxy sees the path as it was typed, but Next decodes it before picking
 * a page: "/%61dmin" and "/admin%2Fusers" both open admin pages. So compare
 * the decoded, slash-collapsed, lower-cased form (repeated decoding catches
 * "%2561"). A path that can't be decoded is compared as typed.
 */
export function normalizeAdminPath(pathname: string): string {
  let path = pathname;
  for (let i = 0; i < 3; i++) {
    let next: string;
    try {
      next = decodeURIComponent(path);
    } catch {
      break;
    }
    if (next === path) break;
    path = next;
  }
  return path.replace(/[\\/]+/g, "/").toLowerCase();
}

export function isAdminPath(pathname: string): boolean {
  const path = normalizeAdminPath(pathname);
  return path === ADMIN_PREFIX || path.startsWith(`${ADMIN_PREFIX}/`);
}
