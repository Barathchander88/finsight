/**
 * A small per-user sliding-window limiter, kept in server memory. It protects
 * the AI provider bill from runaway clicks; the database count in the action
 * backs it up across server instances when history is kept.
 */
const hits = new Map<string, number[]>();

export function allowRequest(key: string, limit: number, windowMs = 60_000, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  }
  return true;
}
