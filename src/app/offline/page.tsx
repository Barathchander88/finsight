import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker when a page can't load without a connection. Static: no personal data. */
export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col px-6 pt-8">
      <Logo />
      <main className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <WifiOff className="size-10 text-muted-foreground" aria-hidden />
        <h1 className="font-heading text-2xl font-semibold">You&apos;re offline</h1>
        <p className="max-w-xs text-muted-foreground">
          FinSight needs a connection to show and save your records. Your entry will need a connection — try again when you&apos;re back
          online.
        </p>
        <a href="/spend" className="mt-2 rounded-xl bg-primary px-5 py-3 font-medium text-primary-foreground">
          Try again
        </a>
      </main>
    </div>
  );
}
