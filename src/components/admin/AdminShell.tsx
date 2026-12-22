"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AuthenticatedUser } from "@/types/admin";

interface AdminShellProps {
  user: AuthenticatedUser;
  children: ReactNode;
}

type NavIconName = "overview" | "providers" | "leads" | "payments" | "recovery";

const NAV_ITEMS: ReadonlyArray<{
  href: string;
  label: string;
  icon: NavIconName;
}> = [
  { href: "/admin", label: "Overview", icon: "overview" },
  { href: "/admin/providers", label: "Providers", icon: "providers" },
  { href: "/admin/leads", label: "Leads", icon: "leads" },
  { href: "/admin/payments", label: "Payments", icon: "payments" },
  { href: "/admin/recovery", label: "Recovery", icon: "recovery" },
];

function NavIcon({ name, className = "h-[18px] w-[18px]" }: { name: NavIconName; className?: string }) {
  switch (name) {
    case "overview":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case "providers":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 9l2-5h14l2 5" />
          <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
          <path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
          <path d="M9 21v-5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5" />
        </svg>
      );
    case "leads":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
          <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </svg>
      );
    case "payments":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case "recovery":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
  }
}

export function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  function isActive(href: string): boolean {
    if (href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/admin/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg text-text">
      {/* Mobile Top Bar (56px, sticky) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-control bg-primary text-xs font-semibold text-primary-fg">
            P
          </span>
          <span className="text-base font-semibold tracking-tight text-text">
            Prowider Admin
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-label="Open admin menu"
          className="inline-flex h-11 w-11 items-center justify-center rounded-control text-text transition-colors duration-150 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
          </svg>
        </button>
      </header>

      {/* Mobile Slide-Over Account Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-text/20 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin menu"
        >
          <button
            type="button"
            aria-label="Close menu backdrop"
            className="flex-1 cursor-default"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="flex min-h-screen w-64 flex-col justify-between border-l border-border bg-surface p-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold text-text">
                  Account
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close admin menu"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-control text-text hover:bg-surface-subtle"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
              <div className="flex flex-col gap-0.5 rounded-control bg-surface-subtle p-3">
                <span className="truncate text-sm font-medium text-text">
                  {user.name}
                </span>
                <span className="truncate text-xs text-text-muted">
                  {user.email}
                </span>
              </div>
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="flex h-11 items-center gap-2 rounded-control px-3 text-sm font-medium text-text hover:bg-surface-subtle"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] text-text-muted" aria-hidden="true">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                <span>Public Site</span>
              </Link>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex h-11 items-center gap-2 rounded-control border border-danger-border px-3 text-sm font-medium text-danger-fg transition-colors duration-150 hover:bg-danger-bg disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-screen">
        {/* Fixed 240px Desktop Sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-border bg-surface p-4 lg:flex">
          <div className="sticky top-4 flex flex-col gap-6">
            <div className="flex items-center justify-between px-2 pt-1">
              <Link href="/admin" className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-control bg-primary text-xs font-semibold text-primary-fg">
                  P
                </span>
                <span className="text-base font-semibold tracking-tight text-text">
                  Prowider
                </span>
              </Link>
              <span className="inline-flex items-center rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Admin
              </span>
            </div>

            <nav aria-label="Admin navigation" className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-10 items-center gap-2.5 rounded-control px-3 text-sm font-medium transition-colors duration-150 ${
                      active
                        ? "bg-surface-subtle text-text"
                        : "text-text-muted hover:bg-surface-subtle/60 hover:text-text"
                    }`}
                  >
                    <NavIcon
                      name={item.icon}
                      className={`h-[18px] w-[18px] ${active ? "text-text" : "text-text-muted"}`}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="sticky bottom-4 flex flex-col gap-3 border-t border-border pt-4">
            <div className="flex flex-col gap-0.5 px-2">
              <span className="truncate text-sm font-medium text-text">
                {user.name}
              </span>
              <span className="truncate text-xs text-text-muted">
                {user.email}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <Link
                href="/"
                className="flex h-9 items-center gap-2 rounded-control px-2 text-xs text-text-muted transition-colors duration-150 hover:bg-surface-subtle/60 hover:text-text"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                <span>Public Site</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex h-9 items-center gap-2 rounded-control px-2 text-left text-xs text-text-muted transition-colors duration-150 hover:bg-danger-bg/60 hover:text-danger-fg disabled:opacity-60"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Fluid Content */}
        <main className="min-w-0 flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-8 lg:pb-8">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
      </div>

      {/* Mobile Fixed 60px Bottom Tab Bar */}
      <nav
        aria-label="Admin mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid h-[60px] grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 ${
                  active ? "text-text" : "text-text-muted hover:text-text"
                }`}
              >
                <NavIcon name={item.icon} className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
