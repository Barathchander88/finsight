import type { Metadata } from "next";
import Link from "next/link";
import { BuiltBy } from "@/components/brand/built-by";
import { Logo } from "@/components/brand/logo";
import { CURRENT_RELEASE, RELEASES } from "@/lib/releases";
import { SHARE_IMAGE } from "@/lib/site";

/** Public and indexable, like the home page. */
export const metadata: Metadata = {
  title: "What's new",
  description: "Every FinSight release, newest first: what changed and when.",
  alternates: { canonical: "/whats-new" },
  robots: { index: true, follow: true },
  openGraph: {
    title: "What's new · FinSight",
    description: "Every FinSight release, newest first: what changed and when.",
    url: "/whats-new",
    images: [SHARE_IMAGE],
    siteName: "FinSight",
    locale: "en_IN",
    type: "website",
  },
};

/** Every FinSight release, newest first. Static: no personal data. */
export default function WhatsNewPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-12">
      <div className="flex items-center justify-between gap-4">
        <Logo />
        <Link href="/overview" className="text-sm font-medium text-primary hover:underline">
          Back to FinSight
        </Link>
      </div>
      <main className="mt-10">
        <h1 className="font-heading text-3xl font-semibold">What&apos;s new</h1>
        <p className="mt-2 text-muted-foreground">You&apos;re on version {CURRENT_RELEASE.version}.</p>
        <ol className="mt-8 grid gap-6">
          {RELEASES.map((release) => (
            <li key={release.version} className="rounded-2xl border bg-card p-5 shadow-card">
              <p className="text-sm text-muted-foreground">
                <time dateTime={release.version.split(".").slice(0, 3).join("-")}>{formatVersionDate(release.version)}</time>
                {release.version === CURRENT_RELEASE.version && <span className="ml-2 font-medium text-income">Latest</span>}
              </p>
              <h2 className="mt-1 font-heading text-xl font-semibold">{release.title}</h2>
              <ul className="mt-3 grid gap-2 text-[15px]">
                {release.notes.map((note) => (
                  <li key={note} className="flex gap-2">
                    <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </main>
      <footer className="mt-12 border-t pt-6">
        <BuiltBy />
      </footer>
    </div>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function formatVersionDate(version: string): string {
  const [y, m, d] = version.split(".").map((n) => Number.parseInt(n, 10));
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : version;
}
