"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useAppHref } from "@/components/shared/use-app-href";
import { NAV_GROUPS, type NavItem, SETTINGS_ITEM } from "@/constants/navigation";
import { cn } from "@/lib/utils";

export function isActive(pathname: string, href: string): boolean {
  // The preview's Overview lives at /preview itself, the parent of every preview page.
  if (href === "/preview") return pathname === "/preview";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ item, onNavigate, pathname }: { item: NavItem; onNavigate?: () => void; pathname: string | null }) {
  const toHref = useAppHref();
  const href = toHref(item.href);
  const active = pathname !== null && isActive(pathname, href);
  const Icon = item.icon;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium text-sidebar-foreground/80 transition-colors [@media(max-height:940px)]:h-8",
        "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-sidebar-ring",
        active && "bg-sidebar-accent text-sidebar-accent-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-sidebar-primary transition-opacity",
          active ? "opacity-100" : "opacity-0",
        )}
      />
      <Icon
        className={cn("size-[17px] shrink-0", active ? "text-sidebar-primary" : "text-sidebar-muted group-hover:text-sidebar-foreground")}
        aria-hidden
      />
      <span className="truncate">{item.label}</span>
      {item.status === "planned" && (
        <span className="ml-auto text-[11px] font-normal text-sidebar-muted" title="In development">
          Soon
        </span>
      )}
    </Link>
  );
}

/** Links render at once; the current page is highlighted when the URL streams in. */
export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavListView onNavigate={onNavigate} pathname={null} />}>
      <NavListWithPath onNavigate={onNavigate} />
    </Suspense>
  );
}

function NavListWithPath({ onNavigate }: { onNavigate?: () => void }) {
  return <NavListView onNavigate={onNavigate} pathname={usePathname()} />;
}

function NavListView({ onNavigate, pathname }: { onNavigate?: () => void; pathname: string | null }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {NAV_GROUPS.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col gap-0.5">
          {group.label && <p className="px-3 pb-1.5 text-[11.5px] font-medium text-sidebar-muted">{group.label}</p>}
          {group.items.map((item) => (
            <NavLink key={item.href} item={item} onNavigate={onNavigate} pathname={pathname} />
          ))}
        </div>
      ))}
    </nav>
  );
}

export function SettingsLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavLink item={SETTINGS_ITEM} onNavigate={onNavigate} pathname={null} />}>
      <SettingsLinkWithPath onNavigate={onNavigate} />
    </Suspense>
  );
}

function SettingsLinkWithPath({ onNavigate }: { onNavigate?: () => void }) {
  return <NavLink item={SETTINGS_ITEM} onNavigate={onNavigate} pathname={usePathname()} />;
}
