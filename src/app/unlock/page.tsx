import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { PinPad, StaleLock } from "@/components/pin/pin-pad";
import { HOME_ROUTE, safeNextPath } from "@/constants/routes";
import { getProfile, requireUser } from "@/lib/auth/dal";
import { devicePinState } from "@/lib/pin/server";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Unlock" };

/** The app-lock screen. The proxy sends page loads here while the PIN is needed. */
export default function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  return (
    <div className="flex min-h-dvh flex-col px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <Logo />
      <main className="flex flex-1 items-center justify-center py-8">
        <Suspense fallback={<div className="h-[28rem] w-full max-w-xs" aria-busy="true" />}>
          <Unlock searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Unlock({ searchParams }: { searchParams: PageProps<"/unlock">["searchParams"] }) {
  await requireUser();
  const [params, profile, supabase] = await Promise.all([searchParams, getProfile(), createClient()]);
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNextPath(raw, HOME_ROUTE);
  const state = await devicePinState(supabase).catch(() => null);
  // No active PIN here (removed, locked, or never set): clear the hint and go on.
  if (state && !state.enabled) return <StaleLock next={next} />;
  const first = profile?.fullName?.split(/\s+/)[0] ?? null;
  return <PinPad next={next} name={first} />;
}
