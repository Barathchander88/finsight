import {
  CalendarCheck,
  Calculator,
  Database,
  Download,
  HeartPulse,
  IndianRupee,
  KeyRound,
  Landmark,
  LockKeyhole,
  Scale,
  Smartphone,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BuiltBy, STUDIO_NAME } from "@/components/brand/built-by";
import { Logo } from "@/components/brand/logo";
import { AndroidAppLink } from "@/components/pwa/android-app-link";
import { buttonVariants } from "@/components/ui/button";
import { PUBLIC_ORIGIN, SITE_DESCRIPTION, SITE_SUMMARY } from "@/lib/site";
import { cn } from "@/lib/utils";

const TITLE = "FinSight — personal finance app for India";

/**
 * The public home page: what FinSight is, for visitors and search engines.
 * Signed-in people never see it (the proxy sends them to the Overview).
 * Static, no personal data; every figure on it is a labelled sample.
 */
export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: { title: TITLE, description: SITE_DESCRIPTION, url: "/", siteName: "FinSight", locale: "en_IN", type: "website" },
};

const ANSWERS = [
  {
    icon: Wallet,
    title: "Safe to spend",
    body: "Your cash, minus bills due before pay day, this month’s goal top-ups and a safety buffer. One honest number, and a daily amount to go with it.",
  },
  {
    icon: HeartPulse,
    title: "Money health",
    body: "A score from 0 to 100 built from six factors in your own records. Factors without enough history are left out, never guessed.",
  },
  {
    icon: Scale,
    title: "Can I afford it?",
    body: "Enter an amount and a date. The answer is Yes, Wait until pay day or Not now, with your lowest balance before and after.",
  },
  {
    icon: CalendarCheck,
    title: "Monthly review",
    body: "Wins, what to watch and what to do next month, for any of the last twelve months.",
  },
] as const;

const LEDGER = [
  ["Accounts", "bank, card, cash and wallets; transfers kept as pairs"],
  ["Transactions", "search, filters, sorting and bulk edit"],
  ["CSV import", "duplicate check before saving, and undo"],
  ["Income", "expected against received, with pay history"],
  ["Recurring bills", "mark paid, skip, pause or cancel"],
  ["Budgets", "weekly to yearly, rollover and alerts"],
  ["Goals, investments and debts", "pace, allocation and interest"],
  ["Reports", "nine kinds, any period, CSV or print"],
  ["Forecast", "7, 30 and 90 days, with what-if scenarios"],
] as const;

const SCREENS = [
  {
    src: "/landing/overview.webp",
    alt: "FinSight Overview on a phone, showing Safe to spend of ₹24,102.35 and how it is worked out",
    caption: "Overview",
  },
  {
    src: "/landing/health.webp",
    alt: "FinSight Money health on a phone, showing a score of 86, Strong, and the first of six factors",
    caption: "Money health",
  },
  {
    src: "/landing/review.webp",
    alt: "FinSight Monthly review on a phone, showing November income, spending, savings and wins",
    caption: "Monthly review",
  },
] as const;

const FAQ = [
  {
    q: "Does FinSight connect to my bank?",
    a: "No. FinSight never asks for bank logins. You add your accounts and spends yourself, or import the CSV file your bank gives you.",
  },
  {
    q: "Is FinSight AI?",
    a: "No. Safe to spend, the health score and the affordability answer are worked out from your own records by fixed rules, and each figure can show the sum behind it.",
  },
  {
    q: "Is there a phone app?",
    a: "Yes. FinSight installs from the browser on Android and iPhone, and there is an Android app to download. It can remind you about bills with notifications, and a PIN keeps it locked on your phone.",
  },
  {
    q: "Which currency does it use?",
    a: "Indian rupees, with Indian digit grouping (₹1,23,456) and the April–March financial year. Accounts in another currency are listed but left out of totals for now.",
  },
  {
    q: "Can I take my data out?",
    a: "Yes. You can export everything as JSON, export transactions as CSV, or delete your account at any time from Settings.",
  },
  {
    q: "Who makes FinSight?",
    a: `FinSight is built by ${STUDIO_NAME}, an AI engineering and product innovation studio.`,
  },
] as const;

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "FinSight",
      url: `${PUBLIC_ORIGIN}/`,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web, Android, iOS",
      description: SITE_SUMMARY,
      inLanguage: "en-IN",
      creator: { "@type": "Organization", name: STUDIO_NAME },
      publisher: { "@type": "Organization", name: STUDIO_NAME },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ],
};

const cta = "h-11 rounded-[10px] px-5 text-[15px]";

export default function HomePage() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:px-8">
        <Link href="/" aria-label="FinSight home" className="w-fit">
          <Logo />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          <Link href="/sign-in" className={cn(buttonVariants({ variant: "ghost" }), "h-11 px-3 text-[15px] sm:px-4")}>
            Sign in
          </Link>
          <Link href="/sign-up" className={cn(buttonVariants(), cta, "hidden sm:inline-flex")}>
            Create your account
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero: the promise, and the one bold moment, a sample Safe to spend with its working. */}
        <section className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-6 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-14 lg:pt-12 lg:pb-24">
          <div className="min-w-0">
            <h1 className="max-w-[15ch] font-heading text-[clamp(2.35rem,6.4vw,4rem)] leading-[1.03] font-semibold tracking-[-0.02em]">
              Know where your money stands, and exactly how we worked it out.
            </h1>
            <p className="mt-5 max-w-[50ch] text-[17px] leading-relaxed text-foreground/80">
              FinSight is a personal-finance app for India. Add your accounts, bills and spends, and it tells you what’s safe to spend until
              pay day, how healthy your money is and whether you can afford something. Every figure opens to show its sum.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/sign-up" className={cn(buttonVariants(), cta)}>
                Create your account
              </Link>
              <Link href="/sign-in" className={cn(buttonVariants({ variant: "outline" }), cta)}>
                Sign in
              </Link>
            </div>
            <p className="mt-5 inline-flex items-center gap-2 text-sm text-muted-foreground">
              <KeyRound className="size-4 shrink-0" aria-hidden />
              No bank logins. You add or import your own records.
            </p>
          </div>

          <SampleSafeToSpend />
        </section>

        <section aria-labelledby="answers-title" className="border-t border-rule">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 id="answers-title" className="max-w-[22ch] font-heading text-[clamp(1.75rem,3.6vw,2.4rem)] leading-tight font-semibold">
              Straight answers about your money
            </h2>
            <p className="mt-3 max-w-[60ch] text-muted-foreground">
              Worked out from your records by fixed rules, never called AI, and always with the sum behind them.
            </p>
            <ul className="mt-10 grid gap-x-12 sm:grid-cols-2">
              {ANSWERS.map(({ icon: Icon, title, body }) => (
                <li key={title} className="border-t border-rule py-6">
                  <h3 className="flex items-center gap-2.5 text-lg font-semibold">
                    <Icon className="size-5 text-lavender" aria-hidden />
                    {title}
                  </h3>
                  <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-foreground/80">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="screens-title" className="bg-lavender-soft/45">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 id="screens-title" className="font-heading text-[clamp(1.75rem,3.6vw,2.4rem)] leading-tight font-semibold">
              Built for your phone first
            </h2>
            <p className="mt-3 max-w-[60ch] text-muted-foreground">
              Note a spend in seconds from the centre button, and see where you stand before you pay.
            </p>
            <div
              tabIndex={0}
              role="region"
              aria-label="App screens"
              className="-mx-5 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0"
            >
              {SCREENS.map((screen) => (
                <figure key={screen.src} className="w-[min(78vw,280px)] shrink-0 snap-center sm:w-auto">
                  <div className="overflow-hidden rounded-[28px] border-[6px] border-[#241e4e] bg-[#241e4e] shadow-float">
                    <Image
                      src={screen.src}
                      alt={screen.alt}
                      width={780}
                      height={1688}
                      sizes="(min-width: 640px) 30vw, 78vw"
                      className="h-auto w-full"
                    />
                  </div>
                  <figcaption className="mt-3 text-center text-sm font-medium">{screen.caption}</figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-6 text-[13px] text-muted-foreground">Screens from FinSight’s preview, filled with fictional sample records.</p>
          </div>
        </section>

        <section aria-labelledby="ledger-title">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-20">
            <div>
              <h2 id="ledger-title" className="max-w-[16ch] font-heading text-[clamp(1.75rem,3.6vw,2.4rem)] leading-tight font-semibold">
                Everything a money notebook needs
              </h2>
              <p className="mt-3 max-w-[44ch] text-muted-foreground">
                The everyday ledger behind the answers. Set-up is seven short steps, and you can stop and come back.
              </p>
            </div>
            <ul className="rounded-xl border border-rule bg-card px-5 shadow-card">
              {LEDGER.map(([name, detail]) => (
                <li
                  key={name}
                  className="flex flex-col gap-0.5 border-b border-rule py-3.5 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                >
                  <span className="font-semibold">{name}</span>
                  <span className="text-[15px] text-muted-foreground sm:text-right">{detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="Privacy and India" className="border-t border-rule">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-2 lg:py-20">
            <div>
              <h2 className="font-heading text-[clamp(1.6rem,3vw,2rem)] leading-tight font-semibold">Private by design</h2>
              <ul className="mt-6 grid gap-4 text-[15px] leading-relaxed">
                <Point icon={KeyRound}>No bank logins, ever. You decide what goes in.</Point>
                <Point icon={Database}>Your records are locked to your account in the database: every table has row-level security.</Point>
                <Point icon={LockKeyhole}>A 4-digit PIN locks the app on each phone after 10 idle minutes.</Point>
                <Point icon={Download}>Export everything, or delete your account, whenever you like.</Point>
              </ul>
            </div>
            <div>
              <h2 className="font-heading text-[clamp(1.6rem,3vw,2rem)] leading-tight font-semibold">Made for India</h2>
              <ul className="mt-6 grid gap-4 text-[15px] leading-relaxed">
                <Point icon={IndianRupee}>Rupees with Indian digit grouping: ₹1,23,456.78.</Point>
                <Point icon={Landmark}>The April–March financial year, and dates in Indian time.</Point>
                <Point icon={Smartphone}>
                  Install it from the browser, or get the Android app. Bill reminders arrive as notifications.
                </Point>
              </ul>
              <AndroidAppLink className="mt-6" />
            </div>
          </div>
        </section>

        <section aria-labelledby="faq-title" className="border-t border-rule">
          <div className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 id="faq-title" className="font-heading text-[clamp(1.6rem,3vw,2rem)] leading-tight font-semibold">
              Questions
            </h2>
            <div className="mt-6">
              {FAQ.map(({ q, a }) => (
                <details key={q} className="group border-b border-rule py-1">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 font-semibold [&::-webkit-details-marker]:hidden">
                    <h3>{q}</h3>
                    <span aria-hidden className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="pb-4 text-[15px] leading-relaxed text-foreground/80">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 lg:pb-24">
          <div className="guilloche rounded-[20px] bg-lavender-soft px-6 py-10 sm:px-10 sm:py-12">
            <h2 className="max-w-[20ch] font-heading text-[clamp(1.75rem,3.6vw,2.4rem)] leading-tight font-semibold">
              Start with one account and this month’s bills.
            </h2>
            <p className="mt-3 max-w-[52ch] text-foreground/80">
              Safe to spend appears as soon as FinSight knows your cash, your bills and your next pay day.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/sign-up" className={cn(buttonVariants(), cta)}>
                Create your account
              </Link>
              <Link href="/sign-in" className={cn(buttonVariants({ variant: "outline" }), cta)}>
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex flex-col gap-2">
            <Logo className="text-[15px]" markClassName="size-6" />
            <BuiltBy />
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/whats-new" className="hover:underline">
              What’s new
            </Link>
            <Link href="/sign-in" className="hover:underline">
              Sign in
            </Link>
            <Link href="/sign-up" className="hover:underline">
              Create your account
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Point({ icon: Icon, children }: { icon: typeof Wallet; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon className="mt-1 size-4.5 shrink-0 text-lavender" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

/** A labelled sample of the Overview hero, with its working. Not anyone's data. */
function SampleSafeToSpend() {
  const rows = [
    { label: "Cash in your accounts", sign: "", amount: "₹53,800.00" },
    { label: "Bills due by 31 Dec", sign: "−", amount: "₹1,199.00" },
    { label: "Goal top-ups this month", sign: "−", amount: "₹8,025.65" },
    { label: "Safety buffer", sign: "−", amount: "₹20,473.00" },
  ];
  return (
    <figure
      aria-label="Sample: how Safe to spend is worked out"
      className="guilloche relative min-w-0 overflow-hidden rounded-[20px] bg-lavender-soft p-5 sm:p-7"
    >
      <p className="text-[15px] font-semibold">Safe to spend</p>
      <p className="mt-3 leading-none">
        <span className="figure-hero align-top text-[clamp(1.5rem,4vw,2.2rem)]">₹</span>
        <span className="figure-hero text-[clamp(3.4rem,11vw,5.6rem)]">24,102</span>
        <span className="figure-hero text-[clamp(1.5rem,4vw,2.2rem)] text-foreground/60">.35</span>
      </p>
      <p className="mt-3 text-[15px]">until salary on 1 Jan</p>
      <p className="mt-0.5 text-[13px] text-foreground/70">About ₹1,268.54 a day for 19 days.</p>

      <div className="mt-6 rounded-xl bg-card px-4 py-1 text-[14px] shadow-card">
        <dl className="tabular">
          {rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-4 border-b border-rule py-2.5">
              <dt className="text-foreground/80">{row.label}</dt>
              <dd className="figure whitespace-nowrap">
                {row.sign && <span className="mr-1 text-muted-foreground">{row.sign}</span>}
                {row.amount}
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 py-2.5 font-semibold">
            <dt>Safe to spend</dt>
            <dd className="figure">₹24,102.35</dd>
          </div>
        </dl>
      </div>
      <figcaption className="mt-4 inline-flex items-center gap-1.5 text-[13px] text-foreground/70">
        <Calculator className="size-3.5 shrink-0" aria-hidden />
        Sample figures, worked out by fixed rules.
      </figcaption>
    </figure>
  );
}
