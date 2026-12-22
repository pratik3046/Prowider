import type { Metadata } from "next";
import { ActiveStatusBadge, QuotaBar } from "@/components/admin/StatusBadge";
import { getProviderOverview } from "@/services/admin.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Providers — Prowider Admin",
};

export default async function AdminProvidersPage() {
  const providers = await getProviderOverview();
  const periodLabel = providers[0]
    ? `${providers[0].periodStart} to ${providers[0].periodEnd}`
    : "Current UTC month";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-text">
            Providers
          </h1>
          <p className="text-sm text-text-muted">
            Usage is read directly from MonthlyProviderUsage.
          </p>
        </div>
        <span className="inline-flex items-center rounded-pill border border-border bg-surface px-3 py-1 text-xs text-text-muted tabular-nums">
          {periodLabel} (UTC)
        </span>
      </header>

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Services</th>
                <th className="px-4 py-3">Used / Quota</th>
                <th className="px-4 py-3">Remaining</th>
                <th className="w-44 px-4 py-3">Utilization</th>
                <th className="px-4 py-3">Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {providers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-sm text-text-muted"
                  >
                    No providers found.
                  </td>
                </tr>
              ) : (
                providers.map((provider) => (
                  <tr
                    key={provider.id}
                    className={
                      provider.isActive
                        ? "transition-colors duration-150 hover:bg-surface-subtle/40"
                        : "bg-surface-subtle/40 text-text-muted"
                    }
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-text">{provider.name}</p>
                      <p className="font-mono text-xs text-text-subtle">
                        {provider.id}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <ActiveStatusBadge isActive={provider.isActive} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {provider.services.map((service) => (
                          <span
                            key={service.id}
                            className="rounded-pill border border-border bg-surface-subtle px-2 py-0.5 text-xs text-text-muted"
                          >
                            {service.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-text tabular-nums">
                      {provider.monthlyAllocatedLeadCount} /{" "}
                      {provider.monthlyLeadQuota}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-text-muted tabular-nums">
                      {provider.remainingQuota}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <QuotaBar percent={provider.utilizationPercent} />
                        </div>
                        <span className="w-11 text-right text-xs font-medium text-text-muted tabular-nums">
                          {provider.utilizationPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {provider.eligibleForNewAllocation ? (
                        <span className="font-medium text-success-fg">
                          Eligible
                        </span>
                      ) : !provider.isActive ? (
                        <span className="font-medium text-text-muted">
                          Inactive
                        </span>
                      ) : (
                        <span className="font-medium text-danger-fg">
                          Quota full
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
