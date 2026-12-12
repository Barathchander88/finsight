"use client";

import { Download, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

/** Chrome/Android's install prompt event (not in the DOM typings). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Mode = "hidden" | "prompt" | "ios" | "installed";

const noSubscribe = () => () => {};

/** What the browser itself allows, before any install prompt arrives. */
function detectMode(): Mode {
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return "installed";
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return isIos ? "ios" : "hidden";
}

/**
 * "Install FinSight": Android/Chrome get the browser's own install prompt;
 * iPhone/iPad get the Share → Add to Home Screen steps. Hidden once installed
 * or where the browser offers no install.
 */
export function InstallAppButton({ className, compact = false }: { className?: string; compact?: boolean }) {
  const detected = useSyncExternalStore(noSubscribe, detectMode, () => "hidden" as Mode);
  // Set only by the browser's events: an install prompt arriving, or the install finishing.
  const [eventMode, setEventMode] = useState<Mode | null>(null);
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const mode = eventMode ?? detected;

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
      setEventMode("prompt");
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setEventMode("installed");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;
  if (mode === "installed") {
    return compact ? null : <p className="text-sm text-muted-foreground">FinSight is installed on this device.</p>;
  }

  if (mode === "ios") {
    return (
      <div className={className}>
        <Button type="button" variant="outline" className="gap-2" onClick={() => setShowIosSteps((v) => !v)} aria-expanded={showIosSteps}>
          <Download className="size-4" aria-hidden />
          Install FinSight
        </Button>
        {showIosSteps && (
          <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li className="flex items-center gap-2">
              <Share className="size-4 shrink-0" aria-hidden /> Tap Share in Safari&apos;s toolbar.
            </li>
            <li className="flex items-center gap-2">
              <SquarePlus className="size-4 shrink-0" aria-hidden /> Choose “Add to Home Screen”, then Add.
            </li>
          </ol>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        className="gap-2"
        onClick={async () => {
          if (!promptEvent) return;
          await promptEvent.prompt();
          const choice = await promptEvent.userChoice;
          if (choice.outcome === "accepted") setEventMode("installed");
          setPromptEvent(null);
        }}
      >
        <Download className="size-4" aria-hidden />
        Install FinSight
      </Button>
    </div>
  );
}
