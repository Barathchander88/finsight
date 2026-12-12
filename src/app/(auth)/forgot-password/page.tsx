import type { Metadata } from "next";
import { AuthHeading, ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Enter the email you signed up with. We'll send a link to choose a new password."
      />
      <ForgotPasswordForm />
    </>
  );
}
