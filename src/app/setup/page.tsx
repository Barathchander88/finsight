import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { isPreviewEnabled } from "@/lib/dev/preview";

export const metadata: Metadata = { title: "Connect Supabase" };

const STEPS = [
  {
    title: "Create a Supabase project",
    body: "In the Supabase dashboard, create a project in the region closest to your users (Mumbai for India).",
  },
  {
    title: "Add the keys to .env.local",
    body: "Copy .env.example to .env.local and fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Add SUPABASE_SECRET_KEY on the server only, for account deletion.",
  },
  {
    title: "Apply the database migrations",
    body: "Review supabase/migrations, then run supabase link and supabase db push. The migrations create every table with Row Level Security switched on.",
  },
  {
    title: "Set the auth redirect URLs",
    body: "Add /auth/confirm and /auth/callback on your site URL to Authentication → URL Configuration, and use the email templates in docs/SECURITY.md.",
  },
];

/** Shown instead of the app until a Supabase project is connected. */
export default function SetupPage() {
  const preview = isPreviewEnabled();
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-6 py-10">
      <Logo />
      <main className="flex flex-1 flex-col justify-center py-12">
        <h1 className="font-heading text-[2rem] leading-tight font-semibold tracking-[-0.015em]">Connect a Supabase project</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
          FinSight stores accounts, transactions and goals in your own Supabase Postgres database, protected per user by Row Level Security.
          It needs a project before anyone can sign in.
        </p>
        <ol className="mt-8 space-y-5">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-semibold">{step.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-muted-foreground">Then restart the server. Full steps are in README.md.</p>
        {preview && (
          <div className="mt-8 flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/preview">Open the development preview</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/preview/onboarding">Preview the setup wizard</Link>
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
