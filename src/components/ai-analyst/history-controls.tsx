"use client";

import { Download, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { clearAnalystHistoryAction, exportAnalystHistoryAction } from "@/actions/ai";
import { useServerAction } from "@/components/shared/use-server-action";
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

/** Download or delete the user's stored analyst conversations. */
export function HistoryControls() {
  const clear = useServerAction(clearAnalystHistoryAction);
  const [exporting, startExport] = useTransition();
  const [open, setOpen] = useState(false);

  const download = () =>
    startExport(async () => {
      const result = await exportAnalystHistoryAction();
      if (!result.ok || !result.data) {
        toast.error(result.ok ? "Nothing to export." : result.error);
        return;
      }
      const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `finsight-analyst-history-${result.data.exportedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={download} disabled={exporting}>
        <Download aria-hidden />
        Export history
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button size="sm" variant="ghost" disabled={clear.pending}>
            <Trash2 aria-hidden />
            Clear history
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all analyst history?</AlertDialogTitle>
            <AlertDialogDescription>
              Every saved question and answer is deleted. Your financial records are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                await clear.run();
                setOpen(false);
              }}
            >
              Clear history
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
