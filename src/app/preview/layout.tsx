import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isPreviewEnabled } from "@/lib/dev/preview";

/** Development-only routes; 404 in production unless explicitly enabled. */
export default function PreviewRootLayout({ children }: { children: ReactNode }) {
  if (!isPreviewEnabled()) notFound();
  return children;
}
