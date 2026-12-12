"use client";

import { Download, Printer } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ReportDocument } from "@/lib/reports/build";
import { reportCsv, reportFilename } from "@/lib/views/reports";

/** CSV is built in the browser from the report on screen; nothing is uploaded. */
export function ReportActions({ doc, printHref }: { doc: ReportDocument; printHref: string }) {
  const download = () => {
    const blob = new Blob([reportCsv(doc)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = reportFilename(doc, "csv");
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Report downloaded as CSV");
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={download}>
        <Download aria-hidden />
        Download CSV
      </Button>
      <Button asChild size="sm">
        <Link href={printHref} target="_blank" rel="noopener">
          <Printer aria-hidden />
          Print or save as PDF
        </Link>
      </Button>
    </>
  );
}

/** Opens the browser's print dialog, where "Save as PDF" is available. */
export function PrintButton() {
  return (
    <Button type="button" size="sm" onClick={() => window.print()}>
      <Printer aria-hidden />
      Print or save as PDF
    </Button>
  );
}
