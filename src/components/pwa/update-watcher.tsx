"use client";

import { Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CURRENT_RELEASE, compareVersions } from "@/lib/releases";
import { claimDialogTurn, releaseDialogTurn } from "@/lib/ui/dialog-turn";

const DISMISSED_KEY = "finsight:update-dismissed";
const CHECK_EVERY_MS = 30 * 60 * 1000;
const FIRST_CHECK_MS = 3000;
const TURN = "update";

interface Served {
  version: string;
  title: string;
  notes: string[];
}

function isServed(v: unknown): v is Served {
  const o = v as Served;
  return !!o && typeof o.version === "string" && typeof o.title === "string" && Array.isArray(o.notes);
}

/**
 * "A new version of FinSight is ready": compares this page's version with the
 * one the server now serves (/api/version) when the app opens, comes back to
 * the front, and every 30 minutes. Update now reloads into the new version.
 * Later hides it until the app is next opened.
 */
export function UpdateWatcher({ enabled }: { enabled: boolean }) {
  const [served, setServed] = useState<Served | null>(null);
  const [updating, setUpdating] = useState(false);
  const checking = useRef(false);

  const check = useCallback(async () => {
    if (checking.current || document.visibilityState !== "visible") return;
    checking.current = true;
    try {
      const res = await fetch("/api/version", { cache: "no-store" });
      if (!res.ok) return;
      const data: unknown = await res.json();
      if (!isServed(data) || compareVersions(data.version, CURRENT_RELEASE.version) <= 0) return;
      if (sessionStorage.getItem(DISMISSED_KEY) === data.version) return;
      if (!claimDialogTurn(TURN)) return;
      setServed(data);
    } catch {
      // Offline or the server is busy: try again later.
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const first = window.setTimeout(() => void check(), FIRST_CHECK_MS);
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, check]);

  const later = () => {
    if (served) sessionStorage.setItem(DISMISSED_KEY, served.version);
    setServed(null);
    releaseDialogTurn(TURN);
  };

  const updateNow = async () => {
    setUpdating(true);
    try {
      await (await navigator.serviceWorker?.getRegistration())?.update();
    } catch {
      // The reload below still fetches the new pages.
    }
    window.location.reload();
  };

  return (
    <Dialog open={served !== null} onOpenChange={(open) => !open && later()}>
      <DialogContent className="sm:max-w-md" data-testid="update-dialog">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="size-5" aria-hidden />
          </div>
          <DialogTitle>A new version of FinSight is ready</DialogTitle>
          <DialogDescription>{served?.title}</DialogDescription>
        </DialogHeader>
        {served && served.notes.length > 0 && (
          <ul className="grid gap-2 text-sm text-muted-foreground">
            {served.notes.slice(0, 4).map((note) => (
              <li key={note} className="flex gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={later} disabled={updating}>
            Later
          </Button>
          <Button type="button" onClick={updateNow} disabled={updating}>
            {updating ? "Updating…" : "Update now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
