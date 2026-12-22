import type { Metadata } from "next";
import Link from "next/link";
import { DashboardRealtimeSync } from "@/components/admin/DashboardRealtimeSync";
import { QuotaBar } from "@/components/admin/StatusBadge";
import { getDashboardSummary } from "@/services/admin.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Overview | Prowider",
};

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
}

function MetricCard({ label, value, hint }: MetricCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default async function AdminOverviewPage() {
  const summary = await getDashboardSummary();

  return (
    <div className="space-y-8">
      <DashboardRealtimeSync
        events={[
          "lead:created",
          "lead:allocated",
          "lead:pending",
          "provider:quota_updated",
          "dashboard:refresh",
        ]}
      />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Dashboard Overview
        </h1>
        <p className="text-sm text-slate-600">
          Live PostgreSQL metrics for providers, services, leads, and current
          UTC month quota utilization.
        </p>
      </div>

      <section
        aria-label="Summary metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <MetricCard
          label="Total Providers"
          value={summary.totalProviders}
          hint={`${summary.activeProviders} active`}
        />
        <MetricCard label="Total Services" value={summary.totalServices} />
        <MetricCard label="Total Leads" value={summary.totalLeads} />
        <MetricCard
          label="Allocated Leads"
          value={summary.allocatedLeads}
        />
        <MetricCard
          label="Pending Leads"
          value={summary.pendingLeads}
          hint={
            summary.failedLeads > 0
              ? `${summary.failedLeads} marked failed`
              : "Awaiting allocation"
          }
        />
        <MetricCard
          label="Total Assignments"
          value={summary.totalAssignments}
        />
      </section>

      <section
        aria-label="Current month quota utilization"
        className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Current Month Provider Quota Utilization
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              UTC period: {summary.quotaPeriod.periodStart} to{" "}
              {summary.quotaPeriod.periodEnd} (source: MonthlyProviderUsage)
            </p>
          </div>
          <p className="text-2xl font-semibold text-slate-900">
            {summary.quotaPeriod.utilizationPercent}%
          </p>
        </div>

        <div className="mt-4">
          <QuotaBar percent={summary.quotaPeriod.utilizationPercent} />
        </div>

        <div className="mt-3 flex flex-wrap gap-6 text-xs text-slate-600">
          <span>
            Used:{" "}
            <strong className="text-slate-900">
              {summary.quotaPeriod.allocatedCount}
            </strong>
          </span>
          <span>
            Total Capacity:{" "}
            <strong className="text-slate-900">
              {summary.quotaPeriod.totalQuota}
            </strong>
          </span>
          <span>
            Remaining:{" "}
            <strong className="text-slate-900">
              {summary.quotaPeriod.remainingQuota}
            </strong>
          </span>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/admin/providers"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            View Providers &amp; Quotas &rarr;
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Inspect active status, supported services, monthly consumption, and
            remaining slots.
          </p>
        </Link>
        <Link
          href="/admin/leads"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Manage Leads &rarr;
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Search, filter, paginate, and inspect assigned providers or stored
            pending reasons.
          </p>
        </Link>
      </section>
    </div>
  );
}
