import type {
  AllocationFailureReason,
  LeadAssignmentStatus,
  LeadStatus,
} from "@prisma/client";

export const ALLOCATION_FAILURE_LABELS: Readonly<
  Record<AllocationFailureReason, string>
> = {
  MANDATORY_PROVIDER_INACTIVE: "Mandatory provider is inactive",
  MANDATORY_PROVIDER_QUOTA_EXHAUSTED:
    "Mandatory provider monthly quota is exhausted",
  INSUFFICIENT_OPTIONAL_PROVIDERS:
    "Not enough eligible optional providers available",
  PROVIDER_SERVICE_MISMATCH: "Provider-service configuration mismatch",
  ALLOCATION_CONCURRENCY_FAILURE:
    "Temporary allocation conflict after retries",
  UNKNOWN_ALLOCATION_ERROR: "Unexpected allocation error",
};

export const LEAD_STATUS_LABELS: Readonly<Record<LeadStatus, string>> = {
  PENDING_ALLOCATION: "Pending Allocation",
  ALLOCATED: "Allocated",
  ALLOCATION_FAILED: "Allocation Failed",
};

export const ASSIGNMENT_STATUS_LABELS: Readonly<
  Record<LeadAssignmentStatus, string>
> = {
  ASSIGNED: "Assigned",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
};

export function formatAllocationFailureReason(
  reason: AllocationFailureReason | null
): string | null {
  if (!reason) {
    return null;
  }
  return ALLOCATION_FAILURE_LABELS[reason] ?? reason;
}
