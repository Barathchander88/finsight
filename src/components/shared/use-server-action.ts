"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { useOptionalAppPrefs } from "@/components/layout/app-prefs";
import type { ActionResult } from "@/lib/validation/common";

export const PREVIEW_NOT_SAVED = "This is the preview: nothing is saved. Sign in with Supabase connected to keep records.";

/**
 * Runs a server action from a button (archive, mark paid, delete…): shows the
 * outcome as a toast, refreshes the page's data on success, and in the
 * development preview explains instead of calling the server.
 */
export function useServerAction<A extends unknown[], T = undefined>(
  action: (...args: A) => Promise<ActionResult<T>>,
  options: { onSuccess?: (data: T | undefined) => void; refresh?: boolean; successToast?: boolean } = {},
) {
  const prefs = useOptionalAppPrefs();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (...args: A) =>
    new Promise<ActionResult<T> | null>((resolve) => {
      if (prefs?.preview) {
        toast.info(PREVIEW_NOT_SAVED);
        resolve(null);
        return;
      }
      startTransition(async () => {
        const result = await action(...args);
        if (result.ok) {
          if (options.successToast !== false && result.message) toast.success(result.message);
          options.onSuccess?.(result.data);
          if (options.refresh !== false) router.refresh();
        } else {
          toast.error(result.error);
        }
        resolve(result);
      });
    });

  return { run, pending };
}
