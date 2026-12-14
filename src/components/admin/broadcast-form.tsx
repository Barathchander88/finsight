"use client";

import { Loader2, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createBroadcastAction, deleteBroadcastDraftAction, sendBroadcastAction } from "@/actions/admin";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { broadcastSchema } from "@/lib/validation/admin";

/** Writes a draft. Sending is a separate, confirmed step. */
export function BroadcastForm({ audience, pushAvailable }: { audience: { all: number; onboarded: number }; pushAvailable: boolean }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [who, setWho] = useState<"onboarded" | "all">("onboarded");
  const [push, setPush] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const input = { title, body, link, audience: who, sendPush: push && pushAvailable };
        const parsed = broadcastSchema.safeParse(input);
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Check the form.");
          return;
        }
        setError(null);
        start(async () => {
          const result = await createBroadcastAction(input);
          if (result.ok) {
            toast.success(result.message);
            setTitle("");
            setBody("");
            setLink("");
            setPush(false);
            router.refresh();
          } else setError(result.error);
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="bc-title">Title</Label>
        <Input id="bc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bc-body">Message (optional)</Label>
        <Textarea id="bc-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={3} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bc-link">Opens (optional)</Label>
        <Input id="bc-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/whats-new" maxLength={200} />
        <p className="text-xs text-muted-foreground">A FinSight path. Tapping the notification opens it.</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Send to</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="bc-audience" checked={who === "onboarded"} onChange={() => setWho("onboarded")} />
          People who finished setup ({audience.onboarded})
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="bc-audience" checked={who === "all"} onChange={() => setWho("all")} />
          Everyone with an account ({audience.all})
        </label>
      </fieldset>
      <div className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
        <Label htmlFor="bc-push" className="font-normal">
          Also send to phones with notifications on
          {!pushAvailable && <span className="block text-xs text-muted-foreground">Push is paused or not set up on this server.</span>}
        </Label>
        <Switch id="bc-push" checked={push && pushAvailable} onCheckedChange={setPush} disabled={!pushAvailable} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Save draft
      </Button>
    </form>
  );
}

export function BroadcastDraftActions({ id, title, reach }: { id: string; title: string; reach: number }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(result.message ?? "Done.");
        router.refresh();
      } else toast.error(result.error ?? "That didn't work.");
    });

  return (
    <div className="flex gap-2">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button size="sm" disabled={pending}>
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
            Send
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send “{title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It goes to about {reach} {reach === 1 ? "inbox" : "inboxes"} now and can&apos;t be taken back. Each person gets it once.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => run(() => sendBroadcastAction(id))}>Send now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => run(() => deleteBroadcastDraftAction(id))}
        aria-label={`Delete draft ${title}`}
      >
        <Trash2 className="size-3.5" aria-hidden />
        Delete
      </Button>
    </div>
  );
}
