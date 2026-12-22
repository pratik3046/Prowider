import Link from "next/link";
import { DatabaseStatusCard } from "@/components/database-status-card";
import { checkDatabaseConnection } from "@/lib/db-health";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await checkDatabaseConnection();

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <div className="space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Lead Generation &amp; Distribution
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-900">
            Prowider
          </h1>
          <p className="text-base leading-7 text-slate-600">
            Lead Generation and Automatic Distribution System designed to route
            customer service enquiries to eligible providers with persistent
            rotation and monthly quota tracking.
          </p>
        </div>

        <DatabaseStatusCard health={health} />

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="space-y-1">
            <h2 className="text-sm font-medium text-slate-900">
              Customer Service Enquiry
            </h2>
            <p className="text-sm text-slate-600">
              Submit a service enquiry directly without creating an account.
            </p>
          </div>
          <Link
            href="/request-service"
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20"
          >
            Request a Service
          </Link>
        </div>

        <p className="text-right text-xs text-slate-500">
          <Link
            href="/admin"
            className="hover:text-slate-800 hover:underline"
          >
            Admin Dashboard &rarr;
          </Link>
        </p>
      </div>
    </main>
  );
}
