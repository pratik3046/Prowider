import type { Metadata } from "next";
import { DashboardRealtimeSync } from "@/components/admin/DashboardRealtimeSync";
import { ActiveStatusBadge, QuotaBar } from "@/components/admin/StatusBadge";
import { getProviderOverview } from "@/services/admin.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Providers | Prowider Admin",
};

export default async function AdminProvidersPage() {
  const providers = await getProviderOverview();
  const periodLabel = providers[0]
    ? `${providers[0].periodStart} to ${providers[0].periodEnd}`
    : "Current UTC month";

  return (
    <div className="space-y-6">
      <DashboardRealtimeSync
        events={["provider:quota_updated", "lead:allocated", "dashboard:refresh"]}
      />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Providers &amp; Monthly Quotas
        </h1>
        <p className="text-sm text-slate-600">
          Current UTC quota window: {periodLabel}. Usage is read directly from
          MonthlyProviderUsage.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Services Supported</th>
                <th className="px-4 py-3">Used / Quota</th>
                <th className="px-4 py-3">Remaining</th>
                <th className="w-44 px-4 py-3">Utilization</th>
                <th className="px-4 py-3">Allocation Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {providers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-sm text-slate-500"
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
                        ? "hover:bg-slate-50/70"
                        : "bg-slate-50/50 text-slate-500"
                    }
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {provider.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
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
                            className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                          >
                            {service.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {provider.monthlyAllocatedLeadCount} /{" "}
                      {provider.monthlyLeadQuota}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {provider.remainingQuota}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <QuotaBar percent={provider.utilizationPercent} />
                        </div>
                        <span className="w-11 text-right text-xs font-medium text-slate-700">
                          {provider.utilizationPercent}%
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {provider.eligibleForNewAllocation ? (
                        <span className="font-medium text-emerald-700">
                          Eligible
                        </span>
                      ) : !provider.isActive ? (
                        <span className="font-medium text-slate-500">
                          Ineligible (inactive)
                        </span>
                      ) : (
                        <span className="font-medium text-rose-700">
                          Ineligible (quota full)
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
