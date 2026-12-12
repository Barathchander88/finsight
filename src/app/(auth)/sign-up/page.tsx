import type { Metadata } from "next";
import { AuthHeading, SignUpForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Create your account" };

export default function SignUpPage() {
  return (
    <>
      <AuthHeading
        title="Create your account"
        description="Set up takes about five minutes: your accounts, income, regular commitments and a goal."
      />
      <SignUpForm />
    </>
  );
}
