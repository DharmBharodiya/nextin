import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPassword } from "@/components/auth/reset-password";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="container placeholder">
          <p role="status">Checking your reset link…</p>
        </main>
      }
    >
      <ResetPassword />
    </Suspense>
  );
}
