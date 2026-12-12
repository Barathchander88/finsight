"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js (offline page + static asset cache). On in production; in
 * development only with FINSIGHT_ENABLE_SW=1, so hot reload isn't cached.
 */
export function ServiceWorker({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // An unsupported or private browser: FinSight works the same without it.
    });
  }, [enabled]);
  return null;
}
