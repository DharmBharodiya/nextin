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

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function ForgotPassword({ searchParams }: Props) {
  await connection();
  const { message } = await searchParams;
  return (
    <PasswordShell
      title="Reset your password"
      intro="Enter your email and we’ll send a link to choose a new password."
    >
      {message === "reset-link-error" && (
        <p className="form-message" role="alert">
          This reset link can’t be used. It may have expired, already been used,
          or been opened in a different browser. Request a new link below, then
          open it in this browser.
        </p>
      )}
      {message === "reset-unavailable" && (
        <p className="form-message" role="alert">
          We couldn’t check your reset link right now. Please try again later by
          requesting a new link.
        </p>
      )}
      <ForgotPasswordForm configured={authIsConfigured()} />
    </PasswordShell>
  );
}

export default function ForgotPasswordPage({ searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="container placeholder">
          <p role="status">Loading password reset…</p>
        </main>
      }
    >
      <ForgotPassword searchParams={searchParams} />
    </Suspense>
  );
}
