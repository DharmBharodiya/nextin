import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";
export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};
export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="container placeholder" role="status">
          Loading sign in…
        </main>
      }
    >
      <AuthPage mode="signin" searchParams={searchParams} />
    </Suspense>
  );
}
