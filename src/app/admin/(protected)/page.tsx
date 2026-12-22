import type { Metadata } from "next";
import Link from "next/link";
import { QuotaBar } from "@/components/admin/StatusBadge";
import { getDashboardSummary } from "@/services/admin.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Overview — Prowider Admin",
};

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
  valueClass?: string;
}

function MetricCard({
  label,
  value,
  hint,
  valueClass = "text-text",
}: MetricCardProps) {
  return (
    <article className="flex h-full flex-col gap-1 rounded-card border border-border bg-surface p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
        {label}
      </p>
      <p className={`text-3xl font-semibold tracking-tight tabular-nums ${valueClass}`}>
        {value}
      </p>
      {hint && (
        <p className="text-xs text-text-muted tabular-nums">{hint}</p>
      )}
    </article>
  );
}

export default async function AdminOverviewPage() {
  const summary = await getDashboardSummary();
  const periodLabel = new Date(
    `${summary.quotaPeriod.periodStart}T00:00:00Z`
  ).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const matchRate =
    summary.totalLeads > 0
      ? `${((summary.allocatedLeads / summary.totalLeads) * 100).toFixed(1)}% auto-matched`
      : "No enquiries yet";

  return (
    <div className="flex flex-col gap-6">
      {/* Header Row */}
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-text">
          Overview
        </h1>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface px-3 py-1 text-xs text-text-muted tabular-nums">
          {periodLabel} (UTC)
        </span>
      </header>

      {/* KPI Grid: 2 cols mobile, 3 cols desktop */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 items-stretch gap-3 sm:gap-4 lg:grid-cols-3"
      >
        <MetricCard
          label="Total Providers"
          value={summary.totalProviders}
          hint={`${summary.activeProviders} active`}
        />
        <MetricCard
          label="Active Services"
          value={summary.totalServices}
          hint="Live catalog"
        />
        <MetricCard
          label="Total Leads"
          value={summary.totalLeads}
          hint="All-time enquiries"
        />
        <MetricCard
          label="Allocated"
          value={summary.allocatedLeads}
          hint={matchRate}
          valueClass="text-success-fg"
        />
        <MetricCard
          label="Pending"
          value={summary.pendingLeads}
          hint={
            summary.failedLeads > 0
              ? `${summary.failedLeads} marked failed`
              : "Awaiting eligible quota"
          }
          valueClass="text-warning-fg"
        />
        <MetricCard
          label="Total Assignments"
          value={summary.totalAssignments}
          hint={
            summary.allocatedLeads > 0
              ? `${(summary.totalAssignments / summary.allocatedLeads).toFixed(1)} providers per lead`
              : "3.0 providers per lead"
          }
        />
      </section>

      {/* Quota Utilization Card */}
      <section
        aria-label="Monthly quota utilization"
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold tracking-tight text-text">
              Monthly Quota Utilization
            </h2>
            <p className="hidden text-xs text-text-muted sm:block">
              Aggregated assignment capacity ({summary.quotaPeriod.periodStart} to{" "}
              {summary.quotaPeriod.periodEnd} UTC)
            </p>
          </div>
          <span className="text-2xl font-semibold tracking-tight text-text tabular-nums sm:text-3xl">
            {summary.quotaPeriod.utilizationPercent}%
          </span>
        </div>

        <QuotaBar percent={summary.quotaPeriod.utilizationPercent} />

        <div className="grid grid-cols-3 gap-2 pt-1 sm:flex sm:items-center sm:gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xs text-text-muted">Used</span>
            <span className="text-sm font-medium text-text tabular-nums">
              {summary.quotaPeriod.allocatedCount}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xs text-text-muted">Capacity</span>
            <span className="text-sm font-medium text-text tabular-nums">
              {summary.quotaPeriod.totalQuota}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xs text-text-muted">Remaining</span>
            <span className="text-sm font-medium text-text tabular-nums">
              {summary.quotaPeriod.remainingQuota}
            </span>
          </div>
        </div>
      </section>

      {/* Quick Action Cards */}
      <section
        aria-label="Quick actions"
        className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4"
      >
        <Link
          href="/admin/providers"
          className="flex h-full flex-col justify-between gap-2 rounded-card border border-border bg-surface p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold tracking-tight text-text">
              Providers &amp; Quotas
            </h3>
            <span className="text-text-muted" aria-hidden="true">
              &rarr;
            </span>
          </div>
          <p className="text-xs text-text-muted sm:text-sm">
            Review active service coverage, monthly utilization, and allocation
            eligibility.
          </p>
        </Link>

        <Link
          href="/admin/leads"
          className="flex h-full flex-col justify-between gap-2 rounded-card border border-border bg-surface p-4 transition-colors duration-150 hover:border-border-strong hover:bg-surface-subtle/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold tracking-tight text-text">
              Lead Management
            </h3>
            <span className="text-text-muted" aria-hidden="true">
              &rarr;
            </span>
          </div>
          <p className="text-xs text-text-muted sm:text-sm">
            Search enquiries, filter pending allocations, and inspect provider
            assignments.
          </p>
        </Link>
      </section>
    </div>
  );
}
