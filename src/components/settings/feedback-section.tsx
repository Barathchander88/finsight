"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { sendFeedbackAction } from "@/actions/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FEEDBACK_KINDS, feedbackSchema } from "@/lib/validation/admin";

export interface OwnFeedback {
  id: string;
  kind: string;
  message: string;
  status: string;
  createdAt: string;
}

const STATUS_TEXT: Record<string, string> = { new: "Received", triaged: "Being looked at", resolved: "Resolved", closed: "Closed" };
const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Settings → Feedback: send a message, and see the ones you sent with their status. */
export function FeedbackSection({ items, available }: { items: readonly OwnFeedback[]; available: boolean }) {
  const [kind, setKind] = useState<"bug" | "idea" | "question" | "other">("bug");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!available) return <p className="text-sm text-muted-foreground">Feedback isn&apos;t available yet. Try again later.</p>;

  return (
    <div className="space-y-6">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const input = { kind, message, page: "/settings" };
          const parsed = feedbackSchema.safeParse(input);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Check the form.");
            return;
          }
          setError(null);
          start(async () => {
            const result = await sendFeedbackAction(input);
            if (result.ok) {
              setMessage("");
              toast.success(result.message);
              router.refresh();
            } else setError(result.error);
          });
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">What is it about?</legend>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_KINDS.map((k) => (
              <label
                key={k.value}
                className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/5"
              >
                <input
                  type="radio"
                  name="feedback-kind"
                  value={k.value}
                  checked={kind === k.value}
                  onChange={() => setKind(k.value)}
                  className="accent-primary"
                />
                {k.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="feedback-message">Your message</Label>
          <Textarea
            id="feedback-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={2000}
            rows={4}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "feedback-error" : undefined}
          />
          <p className="text-xs text-muted-foreground">{message.length}/2000</p>
        </div>
        {error && (
          <p id="feedback-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Send feedback
        </Button>
      </form>

      {items.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">What you&apos;ve sent</h3>
          <ul className="divide-y rounded-lg border">
            {items.map((f) => (
              <li key={f.id} className="px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground">
                    {when.format(new Date(f.createdAt))} · {FEEDBACK_KINDS.find((k) => k.value === f.kind)?.label ?? f.kind}
                  </span>
                  <Badge variant={f.status === "resolved" ? "secondary" : "outline"}>{STATUS_TEXT[f.status] ?? f.status}</Badge>
                </div>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{f.message}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
