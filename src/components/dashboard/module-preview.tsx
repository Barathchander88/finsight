import { CheckCircle2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { navItemFor } from "@/constants/navigation";
import { PageHeader } from "./panel";

/**
 * Placeholder for a module that is planned but not built yet. It says plainly
 * what the module will do and when, instead of showing empty or fake data.
 */
export function ModulePreview({ href }: { href: string }) {
  const item = navItemFor(href);
  if (!item) notFound();
  const Icon = item.icon;

  return (
    <>
      <PageHeader title={item.label} description={item.summary} />
      <section className="rounded-2xl border bg-card p-6 shadow-card md:p-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start">
          <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-muted">
            <Icon className="size-6 text-muted-foreground" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-muted-foreground">
              Not available yet{item.milestone ? ` · arrives in ${item.milestone}` : ""}
            </p>
            <h2 className="mt-1 font-heading text-2xl font-semibold">What {item.label.toLowerCase()} will do</h2>
            {item.capabilities && (
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {item.capabilities.map((c) => (
                  <li key={c} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-income" aria-hidden />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            )}
            {item.rule && (
              <p className="mt-6 flex items-start gap-2.5 rounded-xl bg-muted px-4 py-3 text-sm">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-savings" aria-hidden />
                <span>{item.rule}</span>
              </p>
            )}
            <div className="mt-6">
              <Button variant="outline" asChild>
                <Link href="/overview">Back to overview</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
