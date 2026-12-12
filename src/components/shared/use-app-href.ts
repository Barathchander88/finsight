"use client";

import { createContext, createElement, type ReactNode, useContext } from "react";

/**
 * The app's link prefix: "" when signed in, "/preview" in the development
 * preview. The layout sets it, so links never need the URL (reading the URL
 * in the shell would block prerendering of dynamic routes like /accounts/[id]).
 */
const AppBaseContext = createContext<"" | "/preview">("");

export function AppBaseProvider({ base, children }: { base: "" | "/preview"; children: ReactNode }) {
  return createElement(AppBaseContext.Provider, { value: base }, children);
}

/** Prefixes in-app links with /preview while browsing the development preview. */
export function useAppHref(): (href: string) => string {
  const base = useContext(AppBaseContext);
  return (href: string) => {
    if (base !== "/preview" || !href.startsWith("/") || href.startsWith("/preview")) return href;
    if (href === "/overview") return "/preview";
    if (href.startsWith("/overview?")) return `/preview${href.slice("/overview".length)}`;
    return `/preview${href}`;
  };
}
