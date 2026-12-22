import type { LeadAssignmentStatus, LeadStatus } from "@prisma/client";
import {
  ASSIGNMENT_STATUS_LABELS,
  LEAD_STATUS_LABELS,
} from "@/lib/labels";

const LEAD_STATUS_STYLES: Record<LeadStatus, string> = {
  ALLOCATED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PENDING_ALLOCATION: "bg-amber-50 text-amber-800 ring-amber-200",
  ALLOCATION_FAILED: "bg-rose-50 text-rose-700 ring-rose-200",
};

const ASSIGNMENT_STATUS_STYLES: Record<LeadAssignmentStatus, string> = {
  ASSIGNED: "bg-blue-50 text-blue-700 ring-blue-200",
  ACCEPTED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  EXPIRED: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${LEAD_STATUS_STYLES[status]}`}
    >
      {LEAD_STATUS_LABELS[status]}
    </span>
  );
}

export function AssignmentStatusBadge({
  status,
}: {
  status: LeadAssignmentStatus;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ASSIGNMENT_STATUS_STYLES[status]}`}
    >
      {ASSIGNMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function ActiveStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        isActive
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
          : "bg-slate-100 text-slate-600 ring-slate-300"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          isActive ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

export function QuotaBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  const color =
    clamped >= 100
      ? "bg-rose-500"
      : clamped >= 75
        ? "bg-amber-500"
        : "bg-emerald-500";

  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className={`h-full rounded-full transition-all ${color}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
