import Link from "next/link";
import { DatabaseStatusCard } from "@/components/database-status-card";
import { checkDatabaseConnection } from "@/lib/db-health";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await checkDatabaseConnection();
  const utcLabel = new Date().toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      {/* Minimal Public Header (56px) */}
      <header className="h-14 border-b border-border bg-surface">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-control px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-control bg-primary text-xs font-semibold text-primary-fg">
              P
            </span>
            <span className="text-base font-semibold tracking-tight text-text">
              Prowider
            </span>
          </Link>

          <Link
            href="/admin"
            className="inline-flex h-11 items-center justify-center rounded-control px-3 text-sm font-medium text-text-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:h-10"
          >
            Admin
          </Link>
        </div>
      </header>

      {/* Centered Minimal Hero */}
      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:py-20">
        <div className="flex w-full max-w-xl flex-col items-start gap-6">
          <DatabaseStatusCard health={health} />

          <div className="flex flex-col gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              Prowider
            </h1>
            <p className="max-w-prose text-sm leading-6 text-text-muted">
              Submit a verified service enquiry in under a minute. Our automated
              distribution engine routes each request to eligible local
              providers with active monthly capacity.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 pt-2 sm:w-auto sm:flex-row sm:items-center">
            <Link
              href="/request-service"
              className="inline-flex h-11 w-full items-center justify-center rounded-control bg-primary px-5 text-sm font-medium text-primary-fg transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2 sm:h-10 sm:w-auto"
            >
              Request a Service
            </Link>

            <Link
              href="/admin"
              className="inline-flex h-11 items-center justify-center rounded-control px-3 text-sm font-medium text-text-muted transition-colors duration-150 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:h-10"
            >
              Admin Dashboard &rarr;
            </Link>
          </div>
        </div>
      </main>

      {/* Minimal Single-Line Footer */}
      <footer className="border-t border-border bg-bg px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-text-muted">
            Prowider Lead Generation &amp; Automatic Distribution System
          </p>
          <p className="text-xs text-text-muted tabular-nums">
            UTC Operations &middot; {utcLabel}
          </p>
        </div>
      </footer>
    </div>
  );
}
