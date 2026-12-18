"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import ThemeToggle from "./ThemeToggle";

const NAV = [
  { href: "/inbox", label: "Inbox", key: "inbox", d: "M3 8l9 6 9-6M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" },
  { href: "/deals", label: "Deals", key: "deals", d: "M12 3v18M16.5 7.5C16.5 6 14.5 5 12 5S7.5 6 7.5 8s2 2.6 4.5 3.2c2.5.6 4.5 1.4 4.5 3.3S14.5 18 12 18s-4.5-1-4.5-2.5" },
  { href: "/drafts", label: "Drafts", key: "drafts", d: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" },
  { href: "/creators", label: "Creators", key: "creators", d: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8" },
  { href: "/settings", label: "Settings", key: "settings", d: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
];

function Brand() {
  return (
    <Link href="/inbox" className="flex items-center gap-2.5" aria-label="Hemi home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hemi-logo.svg" alt="" width={36} height={36} className="h-9 w-9" />
      <span className="text-[22px] font-bold tracking-tight text-ink dark:text-white">Hemi</span>
    </Link>
  );
}

function NavList({ counts, onNavigate, demo }: { counts: Record<string, number>; onNavigate?: () => void; demo: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.filter((n) => demo || n.key !== "creators").map((n) => {
        const active = path === n.href || path.startsWith(n.href + "/");
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition-colors ${
              active ? "nav-active text-brand-dark dark:text-white" : "text-muted hover:bg-sunken hover:text-fg"
            }`}
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={n.d} /></svg>
            <span className="flex-1">{n.label}</span>
            {counts[n.key] !== undefined && <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-brand text-white" : "bg-sunken text-muted"}`}>{counts[n.key]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export interface GmailNav { connected: boolean; needsReconnect: boolean; counts: { all: number; primary: number; promotions: number; spam: number } }

function GmailNavSection({ gmail, onNavigate }: { gmail: GmailNav; onNavigate?: () => void }) {
  const path = usePathname();
  const g = useSearchParams().get("g");
  const item = (active: boolean) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${active ? "nav-active text-brand-dark dark:text-white" : "text-muted hover:bg-sunken hover:text-fg"}`;
  const filters: [string, string, number][] = [["all", "All", gmail.counts.all], ["primary", "Primary", gmail.counts.primary], ["promotions", "Promotions", gmail.counts.promotions], ["spam", "Spam", gmail.counts.spam]];
  return (
    <nav aria-label="Gmail" className="flex flex-col gap-1">
      <div className="px-3 text-xs font-bold uppercase tracking-wide text-muted">Gmail (beta)</div>
      {gmail.connected && !gmail.needsReconnect && filters.map(([k, label, n]) => (
        <Link key={k} href={`/inbox?g=${k}`} onClick={onNavigate} aria-current={path === "/inbox" && g === k ? "page" : undefined} className={item(path === "/inbox" && g === k)}>
          <span className="flex-1">{label}</span><span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{n}</span>
        </Link>
      ))}
      <Link href="/gmail" onClick={onNavigate} aria-current={path === "/gmail" ? "page" : undefined} className={item(path === "/gmail")}>
        {!gmail.connected ? "Connect Gmail" : gmail.needsReconnect ? "Reconnect Gmail" : "Disconnect Gmail"}
      </Link>
    </nav>
  );
}

export interface Account { kind: "user" | "demo"; email?: string; owner: boolean; canSignIn?: boolean }

function AccountBox({ account }: { account: Account }) {
  return (
    <div className="rounded-xl border border-line bg-sunken p-3 text-xs leading-relaxed text-muted">
      {account.kind === "demo" ? (
        <>
          <span className="font-semibold text-fg">Demo</span> · sample emails only. Nothing is stored.
          {account.canSignIn && <div className="mt-2"><Link href="/signin" className="font-semibold text-brand-dark underline dark:text-white">Sign in</Link> to use your own emails.</div>}
        </>
      ) : (
        <>
          Signed in as <span className="break-all font-semibold text-fg">{account.email}</span>
          {account.owner && <div className="mt-2"><Link href="/owner" className="font-semibold text-brand-dark underline dark:text-white">Owner mode</Link></div>}
          <form action="/api/auth/signout" method="post" className="mt-2"><button className="font-semibold text-brand-dark underline dark:text-white" type="submit">Sign out</button></form>
        </>
      )}
    </div>
  );
}

export default function AppShell({ children, counts, account, gmail }: { children: React.ReactNode; counts: Record<string, number>; account: Account; gmail?: GmailNav | null }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    if (path) setOpen(false); // close the mobile menu after navigating
  }, [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keyboard users go into the menu when it opens and back to the menu button when it closes.
  const openerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) closeRef.current?.focus();
    else if (wasOpen.current) openerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="nav-logo px-3 py-2.5"><Brand /></div>
      <NavList counts={counts} onNavigate={onNavigate} demo={account.kind === "demo"} />
      {gmail && <Suspense fallback={null}><GmailNavSection gmail={gmail} onNavigate={onNavigate} /></Suspense>}
      <div className="mt-auto flex flex-col gap-3">
        <AccountBox account={account} />
        <div className="rounded-xl border border-line bg-sunken p-3 text-xs leading-relaxed text-muted">
          <span className="font-semibold text-fg">Hemi never sends email.</span> You review and approve every reply yourself.
        </div>
        <ThemeToggle className="w-full" />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block">{sidebar()}</aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
        <button ref={openerRef} type="button" className="btn btn-ghost !px-2.5" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="mobile-menu">
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <Brand />
      </header>

      {/* Mobile slide-out menu (from the left) */}
      <div className={`fixed inset-0 z-40 lg:hidden ${open ? "" : "pointer-events-none"}`} inert={!open}>
        <button type="button" tabIndex={-1} aria-label="Close menu" className={`absolute inset-0 bg-black/50 transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`} onClick={() => setOpen(false)} />
        <div
          id="mobile-menu"
          role="dialog"
          aria-label="Menu"
          className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-xl transition-transform duration-200 ${open ? "translate-x-0" : "-translate-x-full"}`}
        >
          <button ref={closeRef} type="button" className="btn btn-ghost absolute right-3 top-3 !px-2" onClick={() => setOpen(false)} aria-label="Close menu">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          {sidebar(() => setOpen(false))}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
