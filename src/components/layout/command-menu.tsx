"use client";

import { Laptop, LogOut, Moon, Plus, Search, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useAppHref } from "@/components/shared/use-app-href";
import { ALL_NAV_ITEMS } from "@/constants/navigation";
import { QUICK_ADD_KINDS, openQuickAdd } from "./quick-add-events";

/** Global search and command palette (⌘K / Ctrl K). */
export function CommandMenu({ onSignOut }: { onSignOut?: () => void }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setTheme } = useTheme();
  const toHref = useAppHref();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key?.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-9 items-center justify-center rounded-full border bg-card text-sm text-muted-foreground shadow-xs transition-colors hover:border-input hover:text-foreground sm:w-full sm:max-w-sm sm:justify-start sm:gap-2 sm:rounded-lg sm:px-3"
        aria-label="Search FinSight"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="hidden truncate sm:inline">Search pages and actions</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground md:inline">⌘K</kbd>
      </button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        className="top-4 sm:top-1/3"
        title="Search FinSight"
        description="Jump to a page or run an action"
      >
        <Command>
          <CommandInput placeholder="Search pages and actions…" />
          <CommandList>
            <CommandEmpty>Nothing matches. Try “income”, “goal” or “dark”.</CommandEmpty>
            <CommandGroup heading="Go to">
              {ALL_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <CommandItem
                    key={item.href}
                    value={`${item.label} ${item.summary}`}
                    onSelect={() => run(() => router.push(toHref(item.href)))}
                  >
                    <Icon aria-hidden />
                    <span>{item.label}</span>
                    {item.status === "planned" && <CommandShortcut>Soon</CommandShortcut>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Add">
              {QUICK_ADD_KINDS.map((kind) => (
                <CommandItem key={kind.id} value={`Add ${kind.label}`} onSelect={() => run(() => openQuickAdd(kind.id))}>
                  <Plus aria-hidden />
                  <span>Add {kind.label.toLowerCase()}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Appearance">
              <CommandItem value="Light theme" onSelect={() => run(() => setTheme("light"))}>
                <Sun aria-hidden /> Light theme
              </CommandItem>
              <CommandItem value="Dark theme" onSelect={() => run(() => setTheme("dark"))}>
                <Moon aria-hidden /> Dark theme
              </CommandItem>
              <CommandItem value="System theme" onSelect={() => run(() => setTheme("system"))}>
                <Laptop aria-hidden /> Match my device
              </CommandItem>
            </CommandGroup>
            {onSignOut && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Account">
                  <CommandItem value="Sign out" onSelect={() => run(onSignOut)}>
                    <LogOut aria-hidden /> Sign out
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
