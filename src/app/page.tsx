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
            Phase 1 &middot; Foundation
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

        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
          Project foundation and PostgreSQL schema architecture are initialized.
          Enquiry forms, allocation rules, provider dashboards, and real-time
          workflows will be added in subsequent phases.
        </div>
      </div>
    </main>
  );
}
