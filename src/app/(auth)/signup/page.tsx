import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";
export const metadata: Metadata = {
  title: "Create account",
  robots: { index: false, follow: false },
};
export default function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="container placeholder" role="status">
          Loading signup…
        </main>
      }
    >
      <AuthPage mode="signup" searchParams={searchParams} />
    </Suspense>
  );
}
