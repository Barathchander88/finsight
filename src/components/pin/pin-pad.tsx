"use client";

import { Delete, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { clearStaleLockAction, forgotPinAction, unlockAction } from "@/actions/pin";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/** Four dots and a phone-style keypad. Submits on the fourth digit. */
export function PinPad({ next, name }: { next: string; name: string | null }) {
  const router = useRouter();
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = useCallback(
    (pin: string) => {
      startTransition(async () => {
        const result = await unlockAction({ pin, next });
        if (result.status === "ok") {
          router.replace(result.next);
          return;
        }
        setDigits("");
        setError(result.error);
        if ("vibrate" in navigator) navigator.vibrate?.(120);
      });
    },
    [next, router],
  );

  const press = useCallback(
    (key: string) => {
      if (pending) return;
      setError(null);
      if (key === "back") {
        setDigits(digits.slice(0, -1));
        return;
      }
      if (digits.length >= 4) return;
      const value = digits + key;
      setDigits(value);
      if (value.length === 4) submit(value);
    },
    [digits, pending, submit],
  );

  // A hardware keyboard works too.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key ?? "")) press(event.key);
      else if (event.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  return (
    <div className="mx-auto flex w-full max-w-xs flex-col items-center">
      <h1 className="font-heading text-2xl font-semibold">Enter your PIN</h1>
      <p className="mt-1 text-center text-sm text-muted-foreground">
        {name ? `Welcome back, ${name}.` : "Welcome back."} FinSight is locked on this phone.
      </p>

      <div className="mt-8 flex gap-4" role="status" aria-label={`${digits.length} of 4 digits entered`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn(
              "size-4 rounded-full border-2 border-foreground/40 transition-colors",
              i < digits.length && "border-foreground bg-foreground",
              error && "border-destructive",
            )}
          />
        ))}
      </div>

      <p className="mt-4 min-h-10 text-center text-sm font-medium text-destructive" role="alert">
        {pending ? <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" aria-label="Checking" /> : error}
      </p>

      <div className="mt-2 grid w-full grid-cols-3 gap-3">
        {KEYS.map((k) => (
          <PadKey key={k} label={k} onPress={() => press(k)} disabled={pending} />
        ))}
        <span />
        <PadKey label="0" onPress={() => press("0")} disabled={pending} />
        <button
          type="button"
          onClick={() => press("back")}
          disabled={pending || digits.length === 0}
          aria-label="Delete last digit"
          className="flex h-16 items-center justify-center rounded-2xl text-muted-foreground hover:bg-muted disabled:opacity-40"
        >
          <Delete className="size-6" aria-hidden />
        </button>
      </div>

      <form action={forgotPinAction} className="mt-8">
        <button type="submit" className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Forgot PIN? Sign in with your password
        </button>
      </form>
    </div>
  );
}

function PadKey({ label, onPress, disabled }: { label: string; onPress: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      className="tabular flex h-16 items-center justify-center rounded-2xl bg-card text-2xl font-semibold shadow-sm ring-1 ring-border transition-colors hover:bg-muted active:bg-muted disabled:opacity-60"
    >
      {label}
    </button>
  );
}

/** This device has no active PIN any more: forget the lock hint and continue. */
export function StaleLock({ next }: { next: string }) {
  const router = useRouter();
  useEffect(() => {
    void clearStaleLockAction().then(() => router.replace(next));
  }, [next, router]);
  return <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Opening FinSight" />;
}
