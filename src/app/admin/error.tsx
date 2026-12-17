"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

/**
 * Shown in place of an admin page that failed to load. It sits inside the
 * admin layout, so the header and navigation stay. On the live site Next
 * hides the error text; the reference matches the server log line.
 */
export default function AdminErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // A server error clears only after the page is fetched again.
  const retry = () =>
    start(() => {
      router.refresh();
      reset();
    });

  return (
    <div role="alert" className="max-w-xl rounded-xl border bg-card p-6">
      <h1 className="text-xl font-semibold tracking-tight">This admin page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Nothing was changed. Usually a database read failed: check that the admin migrations are applied and that the server key
        (SUPABASE_SECRET_KEY) is set, then try again. The other admin pages may still work.
      </p>
      {error.digest && (
        <p className="mt-3 text-xs text-muted-foreground">
          Reference for the server logs: <span className="font-mono">{error.digest}</span>
        </p>
      )}
      <Button className="mt-5" onClick={retry} disabled={pending}>
        <RotateCcw aria-hidden /> Try again
      </Button>
    </div>
  );
}
