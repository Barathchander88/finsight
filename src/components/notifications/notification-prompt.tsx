"use client";

import { BellRing } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { remindPushLaterAction } from "@/actions/push";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { enablePush, pushState } from "@/lib/push/client";
import { PROMPT_KEY, readPromptMemory, shouldShowPrompt, snoozePrompt } from "@/lib/push/prompt";
import { claimDialogTurn, releaseDialogTurn } from "@/lib/ui/dialog-turn";

const TURN = "push-prompt";
const SHOW_AFTER_MS = 6000; // after the update check, so the two never collide

/**
 * The one-time "Turn on notifications" pop-up, for signed-in phones that can
 * get notifications but don't yet. "Maybe later" brings it back after 3 days
 * (at most 3 times) and leaves a reminder in the bell.
 */
export function NotificationPrompt({ preview = false }: { preview?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const skip = preview || pathname.startsWith("/preview") || pathname.startsWith("/settings");

  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!shouldShowPrompt(readPromptMemory(localStorage.getItem(PROMPT_KEY)), Date.now())) return;
      if ((await pushState()) !== "off" || cancelled) return;
      if (!claimDialogTurn(TURN)) return;
      setOpen(true);
    }, SHOW_AFTER_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [skip]);

  const close = () => {
    setOpen(false);
    releaseDialogTurn(TURN);
  };

  const later = () => {
    const memory = snoozePrompt(readPromptMemory(localStorage.getItem(PROMPT_KEY)), Date.now());
    localStorage.setItem(PROMPT_KEY, JSON.stringify(memory));
    close();
    void remindPushLaterAction().then((r) => {
      if (r.ok && r.data?.added) router.refresh();
    });
  };

  const turnOn = async () => {
    setBusy(true);
    const result = await enablePush();
    setBusy(false);
    if (result.ok) {
      toast.success("Notifications are on. You'll get alerts even when FinSight is closed.");
      close();
    } else {
      toast.error(result.error);
      if (result.denied) later();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && later()}>
      <DialogContent className="sm:max-w-md" data-testid="push-prompt">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <BellRing className="size-5" aria-hidden />
          </div>
          <DialogTitle>Don&apos;t miss a bill</DialogTitle>
          <DialogDescription>
            Turn on notifications and FinSight warns you before bills are due, when a budget is nearly used up, and when your pay
            arrives, even when the app is closed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={later} disabled={busy}>
            Maybe later
          </Button>
          <Button type="button" className="gap-2" onClick={turnOn} disabled={busy}>
            <BellRing className="size-4" aria-hidden />
            {busy ? "Turning on…" : "Turn on notifications"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
