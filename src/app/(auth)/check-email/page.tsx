import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthFormSkeleton, AuthHeading, CheckEmailNotice } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Confirm your email" };

export default function CheckEmailPage() {
  return (
    <>
      <AuthHeading title="Confirm your email" />
      <Suspense fallback={<AuthFormSkeleton />}>
        <CheckEmailNotice />
      </Suspense>
    </>
  );
}
