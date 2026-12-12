"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown when a page fails to load. Never shows internal error details. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-xl flex-col justify-center px-6 py-10">
      <p className="text-sm font-medium text-muted-foreground">Something went wrong</p>
      <h1 className="mt-2 font-heading text-[2rem] leading-tight font-semibold">This page couldn&apos;t load</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Your records are safe. Try again, and if it keeps happening, sign out and back in.
        {error.digest && <span className="mt-2 block text-xs">Reference: {error.digest}</span>}
      </p>
      <div className="mt-6">
        <Button onClick={reset}>
          <RotateCcw aria-hidden /> Try again
        </Button>
      </div>
    </div>
  );
}
