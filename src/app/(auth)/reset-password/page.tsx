import type { Metadata } from "next";
import { AuthHeading, ResetPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

/** Reached from the reset email via /auth/confirm, which signs the user in first. */
export default function ResetPasswordPage() {
  return (
    <>
      <AuthHeading title="Choose a new password" description="You'll stay signed in on this device." />
      <ResetPasswordForm />
    </>
  );
}
