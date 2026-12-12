import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-10">
      <Logo />
      <main className="flex flex-1 flex-col justify-center">
        <p className="text-sm font-medium text-muted-foreground">Page not found</p>
        <h1 className="mt-2 font-heading text-[2rem] leading-tight font-semibold">There&apos;s nothing at this address</h1>
        <p className="mt-3 text-sm text-muted-foreground">Check the link, or go back to your overview.</p>
        <div className="mt-6">
          <Button asChild>
            <Link href="/overview">Go to overview</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
