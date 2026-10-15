import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireOrganizer } from "@/lib/auth/identity";
import { LogoutButton } from "@/components/auth/logout-button";
import { Heading } from "@/components/ui/typography";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <main
          id="workspace-loading"
          className="app-shell placeholder"
          data-theme="light"
        >
          <Heading as="h1" variant="section">Your workspace</Heading>
          <p role="status">Loading your workspace…</p>
        </main>
      }
    >
      <ProtectedWorkspace>{children}</ProtectedWorkspace>
    </Suspense>
  );
}

async function ProtectedWorkspace({ children }: { children: React.ReactNode }) {
  const organizer = await requireOrganizer();
  return (
    <div className="app-shell" data-theme="light">
      <header className="app-header container">
        <Link
          href="/dashboard"
          className="wordmark"
          aria-label="Nextin dashboard"
        >
          nextin<span aria-hidden="true">↗</span>
        </Link>
        <nav aria-label="Workspace navigation">
          <Link href="/dashboard">Your launches</Link>
          <span className="organizer-email">{organizer.email}</span>
          <LogoutButton />
        </nav>
      </header>
      {children}
    </div>
  );
}
