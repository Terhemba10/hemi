import Link from "next/link";
import { signInAvailable } from "@/lib/auth";
import ThemeToggle from "./ThemeToggle";

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Hemi home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hemi-logo.svg" alt="" width={32} height={32} className="h-8 w-8" />
          <span className="text-xl font-bold tracking-tight">Hemi</span>
        </Link>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-muted">
          <Link href="/architecture" className="hover:text-fg">Architecture</Link>
          <Link href="/results" className="hover:text-fg">Results</Link>
          <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/terms" className="hover:text-fg">Terms</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {signInAvailable() && <Link href="/signin" className="btn btn-primary">Sign in</Link>}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line py-8 text-center text-sm text-muted">
      <p>Hemi never sends email. You review every reply and send it yourself.</p>
      <p className="mt-1"><Link className="underline" href="/privacy">Privacy</Link> · <Link className="underline" href="/terms">Terms</Link></p>
    </footer>
  );
}

/** "Try the demo": sample emails only, nothing stored. */
export function DemoButton({ big, ghost }: { big?: boolean; ghost?: boolean }) {
  return (
    <form action="/api/demo/start" method="post">
      <button type="submit" className={`btn ${ghost ? "btn-ghost" : "btn-primary"} ${big ? "!px-6 !py-3 !text-base" : ""}`}>Try the demo</button>
    </form>
  );
}
