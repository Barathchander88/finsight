"use client";

import { Smartphone } from "lucide-react";
import { useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const ANDROID_APK_HREF = "/download/FinSight.apk";

const noSubscribe = () => () => {};
type Where = "server" | "android" | "installed" | "other";

function detect(): Where {
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  if (standalone || document.referrer.startsWith("android-app://")) return "installed";
  return /android/i.test(navigator.userAgent) ? "android" : "other";
}

/**
 * Download link for the FinSight Android app (a signed APK that opens this
 * site full screen). `androidOnly` hides it everywhere except an Android
 * browser; inside the installed app it is always hidden.
 */
export function AndroidAppLink({ className, androidOnly = false }: { className?: string; androidOnly?: boolean }) {
  const where = useSyncExternalStore(noSubscribe, detect, () => "server" as Where);
  if (where === "server" || where === "installed" || (androidOnly && where !== "android")) return null;

  return (
    <div className={className}>
      <a href={ANDROID_APK_HREF} download className={cn(buttonVariants({ variant: "outline" }), "gap-2")}>
        <Smartphone className="size-4" aria-hidden />
        Download the Android app
      </a>
      <p className="mt-2 text-xs text-muted-foreground">
        APK, 1.3 MB. When Android asks, allow installs from your browser, then open the file.
      </p>
    </div>
  );
}
