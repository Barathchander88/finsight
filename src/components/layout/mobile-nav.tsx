"use client";

import { Menu, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { MOBILE_PRIMARY, navItemFor } from "@/constants/navigation";
import { useAppHref } from "@/components/shared/use-app-href";
import { cn } from "@/lib/utils";
import { isActive } from "./nav-list";
import { MobileNavSheet } from "./top-bar";

/** Bottom navigation for phones, with the add button in thumb reach. */
export function MobileNav() {
  return (
    <Suspense fallback={<MobileNavView pathname={null} />}>
      <MobileNavWithPath />
    </Suspense>
  );
}

function MobileNavWithPath() {
  return <MobileNavView pathname={usePathname()} />;
}

function MobileNavView({ pathname }: { pathname: string | null }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const toHref = useAppHref();
  const items = MOBILE_PRIMARY.map((href) => navItemFor(href)).filter((i) => i !== undefined);
  const left = items.slice(0, 2);
  const right = items.slice(2, 3);

  const tab = (path: string, label: string, Icon: typeof Menu) => {
    const href = toHref(path);
    const active = pathname !== null && isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground",
          active && "text-foreground",
        )}
      >
        <Icon className={cn("size-5", active && "text-invest")} aria-hidden />
        {label}
      </Link>
    );
  };

  return (
    <>
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="flex h-16 items-stretch">
          {left.map((item) => tab(item.href, item.label, item.icon))}
          <div className="flex flex-1 items-center justify-center">
            {/* The thumb button opens the one-screen spend entry. */}
            <Link
              href={toHref("/spend")}
              className="-mt-7 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-float ring-4 ring-background"
              aria-label="Add a spend"
            >
              <Plus className="size-6" aria-hidden />
            </Link>
          </div>
          {right.map((item) => tab(item.href, item.label === "Savings goals" ? "Goals" : item.label, item.icon))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground"
          >
            <Menu className="size-5" aria-hidden />
            More
          </button>
        </div>
      </nav>
      <MobileNavSheet open={moreOpen} onOpenChange={setMoreOpen} />
    </>
  );
}
