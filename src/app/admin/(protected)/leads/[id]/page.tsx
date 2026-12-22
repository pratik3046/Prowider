import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ActiveStatusBadge,
  AssignmentStatusBadge,
  LeadStatusBadge,
} from "@/components/admin/StatusBadge";
import { getAdminLeadDetail } from "@/services/admin.service";
import { leadIdParamSchema } from "@/validators/admin.schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lead Detail — Prowider Admin",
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/leads"
          className="inline-flex w-fit items-center text-sm font-medium text-text-muted transition-colors duration-150 hover:text-text"
        >
          &larr; Back to Leads
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-text">
              {lead.customerName}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-text-subtle">{lead.id}</p>
          </div>
          <LeadStatusBadge status={lead.status} />
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 rounded-card border border-border bg-surface p-5 sm:grid-cols-2 sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Mobile Number
          </p>
          <p className="mt-1 text-sm text-text tabular-nums">
            {lead.mobileNumber}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            City
          </p>
          <p className="mt-1 text-sm text-text">{lead.city}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Service
          </p>
          <p className="mt-1 text-sm text-text">{lead.service.name}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Submitted (UTC)
          </p>
          <p className="mt-1 text-sm text-text tabular-nums">
            {formatDate(lead.createdAt)}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Description
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-text">
            {lead.description}
          </p>
        </div>
      </section>

      {lead.allocationFailureReason && (
        <section className="rounded-card border border-warning-border bg-warning-bg p-5 text-sm text-warning-fg">
          <p className="font-semibold">Recorded Allocation Failure Reason</p>
          <p className="mt-1">{lead.allocationFailureLabel}</p>
          <p className="mt-1 font-mono text-xs tabular-nums">
            Code: {lead.allocationFailureReason}
            {lead.allocationAttemptedAt
              ? ` · Last attempt (UTC): ${formatDate(lead.allocationAttemptedAt)}`
              : ""}
          </p>
        </section>
      )}

      <section className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold tracking-tight text-text">
            Assigned Providers ({lead.assignments.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-5 py-3">Provider</th>
                <th className="px-5 py-3">Provider Status</th>
                <th className="px-5 py-3">Assignment Status</th>
                <th className="px-5 py-3">Assigned At (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lead.assignments.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-8 text-center text-sm text-text-muted"
                  >
                    No providers have been assigned to this lead.
                  </td>
                </tr>
              ) : (
                lead.assignments.map((assignment) => (
                  <tr key={assignment.providerId}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-text">
                        {assignment.providerName}
                      </p>
                      <p className="text-xs text-text-muted">
                        {assignment.providerEmail}
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <ActiveStatusBadge isActive={assignment.providerIsActive} />
                    </td>
                    <td className="px-5 py-3">
                      <AssignmentStatusBadge status={assignment.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-text-muted tabular-nums">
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
