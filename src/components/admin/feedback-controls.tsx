"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addFeedbackNoteAction, setFeedbackStatusAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const STATUS_LABELS = { new: "New", triaged: "Looking into it", resolved: "Resolved", closed: "Closed" } as const;

export function FeedbackStatusSelect({ id, status }: { id: string; status: keyof typeof STATUS_LABELS }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Select
      value={status}
      disabled={pending}
      onValueChange={(next) =>
        start(async () => {
          const result = await setFeedbackStatusAction({ id, status: next });
          if (result.ok) {
            toast.success(result.message);
            router.refresh();
          } else toast.error(result.error);
        })
      }
    >
      <SelectTrigger size="sm" aria-label="Status" className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(STATUS_LABELS).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FeedbackNoteForm({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await addFeedbackNoteAction({ id, note });
          if (result.ok) {
            setNote("");
            toast.success(result.message);
            router.refresh();
          } else toast.error(result.error);
        });
      }}
    >
      <label htmlFor={`note-${id}`} className="sr-only">
        Private note
      </label>
      <Textarea
        id={`note-${id}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Private note (only you see it)"
        maxLength={2000}
        rows={1}
        className="min-h-9 flex-1"
      />
      <Button type="submit" variant="outline" size="sm" disabled={pending || !note.trim()}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Add note
      </Button>
    </form>
  );
}
