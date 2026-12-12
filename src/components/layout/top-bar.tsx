"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CommandMenu } from "./command-menu";
import { NavList, SettingsLink } from "./nav-list";

export function MobileNavSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <SheetDescription className="sr-only">Move between FinSight sections</SheetDescription>
        <div className="flex h-16 items-center px-5 text-white">
          <Logo markClassName="text-white" />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavList onNavigate={close} />
        </div>
        <div className="border-t border-sidebar-border p-3">
          <SettingsLink onNavigate={close} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Sticky top bar: search on the left, period, quick add, notifications and
 * profile on the right (passed in as `end`, because they depend on the user).
 */
export function TopBar({ end, onSignOut }: { end: ReactNode; onSignOut?: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="flex h-16 items-center gap-3 px-4 md:px-8">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" aria-hidden />
        </Button>
        <Link href="/overview" className="mr-1 shrink-0 lg:hidden" aria-label="FinSight overview">
          <Logo className="hidden sm:inline-flex" />
          <span className="sr-only sm:hidden">FinSight</span>
        </Link>
        <div className="min-w-0 flex-1">
          <CommandMenu onSignOut={onSignOut} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">{end}</div>
      </div>
      <MobileNavSheet open={menuOpen} onOpenChange={setMenuOpen} />
    </header>
  );
}
