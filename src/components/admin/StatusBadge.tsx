import type { LeadAssignmentStatus, LeadStatus } from "@prisma/client";
import {
  ASSIGNMENT_STATUS_LABELS,
  LEAD_STATUS_LABELS,
} from "@/lib/labels";

const LEAD_STATUS_STYLES: Record<LeadStatus, string> = {
  ALLOCATED:
    "bg-success-bg text-success-fg border-success-border",
  PENDING_ALLOCATION:
    "bg-warning-bg text-warning-fg border-warning-border",
  ALLOCATION_FAILED:
    "bg-danger-bg text-danger-fg border-danger-border",
};

const ASSIGNMENT_STATUS_STYLES: Record<LeadAssignmentStatus, string> = {
  ASSIGNED: "bg-info-bg text-info-fg border-info-border",
  ACCEPTED: "bg-success-bg text-success-fg border-success-border",
  REJECTED: "bg-danger-bg text-danger-fg border-danger-border",
  EXPIRED: "bg-surface-subtle text-text-muted border-border",
};

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-medium ${LEAD_STATUS_STYLES[status]}`}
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
      className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 text-xs font-medium ${ASSIGNMENT_STATUS_STYLES[status]}`}
    >
      {ASSIGNMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function ActiveStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-xs font-medium ${
        isActive
          ? "bg-success-bg text-success-fg border-success-border"
          : "bg-surface-subtle text-text-muted border-border"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-pill ${
          isActive ? "bg-success-fg" : "bg-text-subtle"
        }`}
      />
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

export function QuotaBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div
      className="h-2 w-full overflow-hidden rounded-pill bg-surface-subtle"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Quota utilization"
    >
      <div
        className="h-full rounded-pill bg-primary transition-all duration-150"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
