import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFormSkeleton, AuthHeading, SignInForm } from "@/components/auth/auth-forms";
import { AndroidAppLink } from "@/components/pwa/android-app-link";
import { InstallAppButton } from "@/components/pwa/install-app-button";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <AuthHeading title="Welcome back" description="Sign in to see where your money stands." />
      <Suspense fallback={<AuthFormSkeleton />}>
        <SignInForm />
      </Suspense>
      <InstallAppButton className="mt-6" compact />
      <AndroidAppLink className="mt-4" androidOnly />
    </>
  );
}
