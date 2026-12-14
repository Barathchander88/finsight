import { Info, TriangleAlert } from "lucide-react";
import { connection } from "next/server";
import { getProductSettings } from "@/lib/settings/product";
import { visibleBanner } from "@/lib/settings/product-settings";
import { cn } from "@/lib/utils";

/**
 * The owner's banner (/admin/settings → Banner), shown above every app page.
 * Renders nothing when it is off or can't be read. Read at request time so a
 * build never bakes it in.
 */
export async function ProductBanner() {
  await connection();
  const banner = visibleBanner(await getProductSettings());
  if (!banner) return null;
  const Icon = banner.tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      role={banner.tone === "warning" ? "alert" : "status"}
      data-testid="product-banner"
      className={cn(
        "mb-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm",
        banner.tone === "warning" ? "border-warning/40 bg-warning/10" : "border-primary/25 bg-primary/5",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{banner.message}</p>
    </div>
  );
}
