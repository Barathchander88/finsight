"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { setUserDisabledAction } from "@/actions/admin";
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

/** Block or restore sign-in for one account. Their records are untouched. */
export function UserAccessButton({
  userId,
  email,
  disabled,
  isSelf,
}: {
  userId: string;
  email: string | null;
  disabled: boolean;
  isSelf: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (isSelf) return <p className="text-sm text-muted-foreground">This is your own account, so it can&apos;t be disabled here.</p>;

  const run = () =>
    start(async () => {
      const result = await setUserDisabledAction({ userId, disabled: !disabled });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else toast.error(result.error);
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant={disabled ? "outline" : "destructive"} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {disabled ? "Restore sign-in" : "Block sign-in"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{disabled ? "Restore sign-in?" : "Block sign-in?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {disabled
              ? `${email ?? "This person"} will be able to sign in again.`
              : `${email ?? "This person"} won't be able to sign in. Their records stay as they are. A session already open ends when its sign-in token expires, within about an hour.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={run}>{disabled ? "Restore sign-in" : "Block sign-in"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
