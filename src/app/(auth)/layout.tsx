import Link from "next/link";
import type { ReactNode } from "react";
import { BuiltBy } from "@/components/brand/built-by";
import { Logo } from "@/components/brand/logo";

/**
 * Sign-in pages: the form on paper, and on wide screens a navy statement
 * panel showing the one thing FinSight promises — every figure shows its working.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-10">
        <Link href="/sign-in" className="w-fit" aria-label="FinSight">
          <Logo />
        </Link>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
        <p className="text-xs text-muted-foreground">Your records stay private to your account. FinSight never asks for bank logins.</p>
        <BuiltBy className="mt-3" />
      </div>
      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-center lg:px-14 xl:px-20"
      >
        <div className="pointer-events-none absolute -top-40 -right-40 size-[34rem] rounded-full border border-white/5" />
        <div className="pointer-events-none absolute -top-20 -right-20 size-[22rem] rounded-full border border-white/5" />
        <p className="max-w-md font-heading text-[2.4rem] leading-[1.12] font-semibold tracking-[-0.015em] text-white">
          Know where your money stands, and exactly how we worked it out.
        </p>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-sidebar-muted">
          Income, spending, savings and net worth from your own records. Every figure opens to show its sum.
        </p>

        <figure className="mt-10 w-full max-w-md rounded-2xl bg-white p-5 text-[13px] text-ink shadow-float [--foreground:#241e4e] [--ink:#241e4e] [--muted-foreground:#5b5677] [--rule:rgb(36_30_78/0.1)]">
          <figcaption className="flex items-center justify-between border-b border-dashed border-rule pb-3">
            <span className="font-semibold">Net savings · December</span>
            <span className="text-xs text-muted-foreground">How this is calculated</span>
          </figcaption>
          <dl className="tabular mt-3 space-y-2">
            <div className="flex justify-between">
              <dt>Income posted</dt>
              <dd>₹33,000.00</dd>
            </div>
            <div className="flex justify-between">
              <dt>
                <span className="mr-2 text-muted-foreground">−</span>Expenses posted
              </dt>
              <dd>₹16,200.00</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>
                <span className="mr-2">·</span>Card payment (a transfer)
              </dt>
              <dd>not counted</dd>
            </div>
            <div className="flex justify-between border-t border-ink pt-2 font-semibold">
              <dt>
                <span className="mr-2 text-muted-foreground">=</span>Net savings
              </dt>
              <dd className="figure text-base">₹16,800.00</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Example figures. Paying a card bill moves money between your accounts, so it is never counted twice.
          </p>
        </figure>
      </aside>
    </div>
  );
}
