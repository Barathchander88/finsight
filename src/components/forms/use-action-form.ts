"use client";

import { useState, useTransition } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useOptionalAppPrefs } from "@/components/layout/app-prefs";
import { PREVIEW_NOT_SAVED } from "@/components/shared/use-server-action";
import type { ActionResult } from "@/lib/validation/common";

/**
 * Submits validated form values to a server action, maps server-side field
 * errors back onto the form, and reports the outcome with a toast.
 */
export function useActionForm<TValues extends FieldValues, TData>(
  form: UseFormReturn<TValues>,
  action: (values: TValues) => Promise<ActionResult<TData>>,
  options: {
    onSuccess?: (result: { data?: TData; message?: string }) => void;
    successToast?: boolean;
    /** The action handles the preview itself (e.g. onboarding navigation). */
    previewSafe?: boolean;
  } = {},
) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const prefs = useOptionalAppPrefs();

  const submit = form.handleSubmit((values) => {
    setFormError(null);
    // The preview validates like the real thing, then explains instead of saving.
    if (prefs?.preview && options.previewSafe !== true) {
      toast.info(PREVIEW_NOT_SAVED);
      return;
    }
    startTransition(async () => {
      const result = await action(values);
      if (!result) return; // the action redirected
      if (result.ok) {
        if (options.successToast !== false && result.message) toast.success(result.message);
        options.onSuccess?.(result);
        return;
      }
      for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
        form.setError(field as Path<TValues>, { message });
      }
      setFormError(result.error);
    });
  });

  return { submit, pending, formError, setFormError };
}
