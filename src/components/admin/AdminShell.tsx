"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  RealtimeProvider,
  useRealtime,
  type RealtimeConnectionStatus,
} from "@/components/admin/RealtimeProvider";
import type { AuthenticatedUser } from "@/types/admin";

interface AdminShellProps {
  user: AuthenticatedUser;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/providers", label: "Providers" },
  { href: "/admin/leads", label: "Leads" },
  { href: "/test-tools", label: "Test Tools" },
] as const;

const CONNECTION_BADGE: Record<
  RealtimeConnectionStatus,
  { dot: string; label: string; text: string }
> = {
  connected: { dot: "bg-emerald-500", label: "Live", text: "text-emerald-700" },
  connecting: {
    dot: "bg-amber-500",
    label: "Connecting",
    text: "text-amber-700",
  },
  disconnected: {
    dot: "bg-rose-500",
    label: "Reconnecting",
    text: "text-rose-700",
  },
  unavailable: {
    dot: "bg-slate-400",
    label: "Offline",
    text: "text-slate-500",
  },
};

function ConnectionIndicator() {
  const { status } = useRealtime();
  const styles = CONNECTION_BADGE[status];

  return (
    <span
      title="Real-time dashboard connection status"
      className={`inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium ${styles.text}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${styles.dot}`}
      />
      {styles.label}
    </span>
  );
}

function AdminShellInner({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { disconnect } = useRealtime();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
      disconnect();
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/admin/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const navContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2 px-2">
          <Link href="/admin" className="block">
            <span className="text-lg font-semibold tracking-tight text-slate-900">
              Prowider
            </span>
            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Admin
            </span>
          </Link>
        </div>

        <div className="px-2">
          <ConnectionIndicator />
        </div>

        <nav aria-label="Admin navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-4">
        <div className="px-2">
          <p className="truncate text-sm font-medium text-slate-900">
            {user.name}
          </p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
        </div>

        <div className="space-y-1">
          <Link
            href="/"
            className="block rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            &larr; Public Site
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
          >
            {loggingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <Link href="/admin" className="text-base font-semibold text-slate-900">
          Prowider <span className="text-xs font-normal text-slate-500">Admin</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle navigation menu"
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          {mobileMenuOpen ? "Close" : "Menu"}
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 bg-white p-4 shadow-lg">
            {navContent}
          </aside>
        </div>
      )}

      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Desktop sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-5 lg:block">
          <div className="sticky top-5 h-[calc(100vh-2.5rem)]">
            {navContent}
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export function AdminShell({ user, children }: AdminShellProps) {
  return (
    <RealtimeProvider>
      <AdminShellInner user={user}>{children}</AdminShellInner>
    </RealtimeProvider>
  );
}
