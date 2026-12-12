"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { undoImportAction } from "@/actions/import";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export function UndoImportButton({ batchId, filename, rows }: { batchId: string; filename: string; rows: number }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useServerAction(undoImportAction);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} disabled={pending}>
        <Undo2 aria-hidden />
        Undo
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo the import of {filename}?</AlertDialogTitle>
            <AlertDialogDescription>
              All {rows} {rows === 1 ? "transaction" : "transactions"} it added are removed, including any you edited since. You can import
              the file again afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setOpen(false);
                void run(batchId);
              }}
            >
              Undo import
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
