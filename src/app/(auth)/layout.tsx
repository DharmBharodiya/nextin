import Link from "next/link";
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="app-shell" data-theme="light">
      <header className="app-header container">
        <Link href="/" className="wordmark" aria-label="Nextin home">
          nextin<span aria-hidden="true">↗</span>
        </Link>
        <Link href="/" className="text-link">
          Back to home
        </Link>
      </header>
      {children}
    </div>
  );
}
