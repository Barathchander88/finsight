/** Route groups used by the proxy and navigation. */
export const AUTH_ROUTES = ["/sign-in", "/sign-up", "/forgot-password"] as const;

/** Signed-in-only areas. */
export const PROTECTED_PREFIXES = [
  "/overview",
  "/transactions",
  "/income",
  "/expenses",
  "/budgets",
  "/accounts",
  "/recurring",
  "/forecast",
  "/afford",
  "/health",
  "/review",
  "/goals",
  "/investments",
  "/debts",
  "/reports",
  "/ai-analyst",
  "/settings",
  "/spend",
  "/unlock",
  "/onboarding",
  "/reset-password",
  "/api/v1",
] as const;

export const HOME_ROUTE = "/overview";
export const SIGN_IN_ROUTE = "/sign-in";

export function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isAuthRoute(pathname: string): boolean {
  return (AUTH_ROUTES as readonly string[]).includes(pathname);
}

/** Only same-site relative paths are allowed as post-login destinations. */
export function safeNextPath(value: string | null | undefined, fallback = HOME_ROUTE): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  try {
    const url = new URL(value, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    return `${url.pathname}${url.search}`;
  } catch {
    return fallback;
  }
}
