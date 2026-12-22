import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardRealtimeSync } from "@/components/admin/DashboardRealtimeSync";
import {
  ActiveStatusBadge,
  AssignmentStatusBadge,
  LeadStatusBadge,
} from "@/components/admin/StatusBadge";
import { getAdminLeadDetail } from "@/services/admin.service";
import { leadIdParamSchema } from "@/validators/admin.schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lead Detail | Prowider Admin",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  });
}

export default async function AdminLeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const parsed = leadIdParamSchema.safeParse(id);
  if (!parsed.success) {
    notFound();
  }

  const lead = await getAdminLeadDetail(parsed.data);
  if (!lead) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <DashboardRealtimeSync
        events={["lead:allocated", "lead:pending", "dashboard:refresh"]}
      />
      <div className="space-y-2">
        <Link
          href="/admin/leads"
          className="inline-flex items-center text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          &larr; Back to Leads
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {lead.customerName}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-slate-500">{lead.id}</p>
          </div>
          <LeadStatusBadge status={lead.status} />
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Mobile Number
          </p>
          <p className="mt-1 text-sm text-slate-900">{lead.mobileNumber}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            City
          </p>
          <p className="mt-1 text-sm text-slate-900">{lead.city}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Service
          </p>
          <p className="mt-1 text-sm text-slate-900">{lead.service.name}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Submitted (UTC)
          </p>
          <p className="mt-1 text-sm text-slate-900">
            {formatDate(lead.createdAt)}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Description
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-800">
            {lead.description}
          </p>
        </div>
      </section>

      {lead.allocationFailureReason && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Recorded Allocation Failure Reason</p>
          <p className="mt-1">{lead.allocationFailureLabel}</p>
          <p className="mt-1 font-mono text-xs text-amber-800">
            Code: {lead.allocationFailureReason}
            {lead.allocationAttemptedAt
              ? ` · Last attempt (UTC): ${formatDate(lead.allocationAttemptedAt)}`
              : ""}
          </p>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Assigned Providers ({lead.assignments.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-6 py-3">Provider</th>
                <th className="px-6 py-3">Provider Status</th>
                <th className="px-6 py-3">Assignment Status</th>
                <th className="px-6 py-3">Assigned At (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lead.assignments.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-8 text-center text-sm text-slate-500"
                  >
                    No providers have been assigned to this lead.
                  </td>
                </tr>
              ) : (
                lead.assignments.map((assignment) => (
                  <tr key={assignment.providerId}>
                    <td className="px-6 py-3">
                      <p className="font-medium text-slate-900">
                        {assignment.providerName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {assignment.providerEmail}
                      </p>
                    </td>
                    <td className="px-6 py-3">
                      <ActiveStatusBadge isActive={assignment.providerIsActive} />
                    </td>
                    <td className="px-6 py-3">
                      <AssignmentStatusBadge status={assignment.status} />
                    </td>
                    <td className="whitespace-nowrap px-6 py-3 text-xs text-slate-600">
                      {formatDate(assignment.assignedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
