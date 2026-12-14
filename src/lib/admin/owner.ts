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

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PREFIX || pathname.startsWith(`${ADMIN_PREFIX}/`);
}
