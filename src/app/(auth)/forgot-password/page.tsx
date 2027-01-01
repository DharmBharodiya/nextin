import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { PasswordShell } from "@/components/auth/password-shell";
import { authIsConfigured } from "@/lib/auth/config";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
};

async function ForgotPassword() {
  await connection();
  return (
    <PasswordShell
      title="Reset your password"
      intro="Enter your email and we’ll send a link to choose a new password."
    >
      <ForgotPasswordForm configured={authIsConfigured()} />
    </PasswordShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="container placeholder" role="status">
          Loading password reset…
        </main>
      }
    >
      <ForgotPassword />
    </Suspense>
  );
}
