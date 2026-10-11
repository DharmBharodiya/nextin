import Link from "next/link";
import { ArrowUpRight } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="site-header container">
      <Link href="/" className="wordmark" aria-label="Nextin home">
        nextin<span aria-hidden="true">↗</span>
      </Link>
      <nav aria-label="Main navigation">
        <Link href="/#the-idea">The idea</Link>
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/login" className="nav-login">
          Sign in <ArrowUpRight />
        </Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer container">
      <div>
        <Link href="/" className="wordmark" aria-label="Nextin home">
          nextin<span aria-hidden="true">↗</span>
        </Link>
        <p>The launch layer for what’s next.</p>
      </div>
      <nav aria-label="Footer navigation">
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/dashboard">App preview</Link>
        <Link href="/login">Sign in</Link>
      </nav>
      <p className="footer-note">Built for what comes next.</p>
    </footer>
  );
}
