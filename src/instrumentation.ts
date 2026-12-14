import type { Instrumentation } from "next";

/**
 * Server error reporting. Errors are written to the server log as one JSON
 * line with no personal data: the route pattern (not the URL, whose query
 * string can hold search terms or amounts), the method, the error's name and
 * digest. Nothing is sent to a third party; point a log drain at stdout to
 * collect them in production. The same fields are also counted per day in
 * the app's own database (app_errors) for /admin/system-health, best effort.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const error = err instanceof Error ? err : new Error(String(err));
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  console.error(
    JSON.stringify({
      level: "error",
      at: new Date().toISOString(),
      kind: "request_error",
      name: error.name,
      // Messages from our own code are plain sentences; database messages never reach here unmapped.
      message: error.message.slice(0, 300),
      digest,
      method: request.method,
      route: context.routePath,
      routeType: context.routeType,
      renderSource: "renderSource" in context ? context.renderSource : undefined,
    }),
  );
  await countError(context.routePath, error.name, digest);
};

/** Adds one to today's count for this route and error name. Never throws. */
async function countError(route: string, name: string, digest: string | undefined): Promise<void> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    if (!admin) return;
    await admin.rpc("admin_record_error", { p_route: route, p_name: name.slice(0, 100), p_digest: digest ?? null });
  } catch {
    // Counting is a nice-to-have; the log line above is the record.
  }
}
