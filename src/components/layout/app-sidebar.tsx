import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { NavList, SettingsLink } from "./nav-list";

/** Desktop navigation rail. Fully static, so it renders instantly. */
export function AppSidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
      <div className="flex h-16 items-center px-5">
        <Link href="/overview" className="rounded-md text-white focus-visible:outline-sidebar-ring" aria-label="FinSight overview">
          <Logo markClassName="text-white" />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4">
        <NavList />
      </div>
      <div className="border-t border-sidebar-border px-3 py-3">
        <SettingsLink />
        <p className="mt-3 flex items-start gap-2 px-3 text-[11.5px] leading-snug text-sidebar-muted [@media(max-height:820px)]:hidden">
          <ShieldCheck className="mt-px size-3.5 shrink-0 text-sidebar-primary" aria-hidden />
          Your records are private to your account. No bank logins, ever.
        </p>
      </div>
    </aside>
  );
}
