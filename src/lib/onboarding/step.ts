/** Which onboarding step to show: the one asked for, but never past the furthest reached. */
export function resolveOnboardingStep(requested: unknown, furthest: number): number {
  const max = Math.min(Math.max(Math.trunc(furthest) || 1, 1), 7);
  const raw = Array.isArray(requested) ? requested[0] : requested;
  const n = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n)) return max;
  return Math.min(Math.max(n, 1), max);
}
