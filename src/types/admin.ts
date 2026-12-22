import type {
  AllocationFailureReason,
  LeadAssignmentStatus,
  LeadStatus,
  UserRole,
} from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface DashboardSummary {
  totalProviders: number;
  activeProviders: number;
  totalServices: number;
  totalLeads: number;
  allocatedLeads: number;
  pendingLeads: number;
  failedLeads: number;
  totalAssignments: number;
  quotaPeriod: {
    periodStart: string;
    periodEnd: string;
    allocatedCount: number;
    totalQuota: number;
    remainingQuota: number;
    utilizationPercent: number;
  };
}

export interface ProviderOverviewItem {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  services: Array<{
    id: string;
    name: string;
    slug: string;
  }>;
  monthlyAllocatedLeadCount: number;
  monthlyLeadQuota: number;
  remainingQuota: number;
  utilizationPercent: number;
  eligibleForNewAllocation: boolean;
  periodStart: string;
  periodEnd: string;
}

export interface AdminLeadAssignmentSummary {
  providerId: string;
  providerName: string;
  providerEmail: string;
  providerIsActive: boolean;
  assignedAt: string;
  status: LeadAssignmentStatus;
}

export interface AdminLeadListItem {
  id: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  service: {
    id: string;
    name: string;
    slug: string;
  };
  description: string;
  createdAt: string;
  status: LeadStatus;
  allocationFailureReason: AllocationFailureReason | null;
  allocationFailureLabel: string | null;
  allocationAttemptedAt: string | null;
  assignedProviders: Array<{
    id: string;
    name: string;
  }>;
}

export interface AdminLeadDetail extends Omit<AdminLeadListItem, "assignedProviders"> {
  updatedAt: string;
  assignments: AdminLeadAssignmentSummary[];
}

export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  currentPage: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

export interface LeadFilterOptions {
  services: Array<{ id: string; name: string }>;
  providers: Array<{ id: string; name: string; isActive: boolean }>;
}
