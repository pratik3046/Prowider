import "server-only";
import { LeadStatus, type Prisma } from "@prisma/client";
import { formatAllocationFailureReason } from "@/lib/labels";
import { getPrismaClient } from "@/lib/prisma";
import { getUtcMonthWindow } from "@/services/distribution-rules";
import type {
  AdminLeadDetail,
  AdminLeadListItem,
  DashboardSummary,
  LeadFilterOptions,
  PaginatedResponse,
  ProviderOverviewItem,
} from "@/types/admin";
import type { AdminLeadsQueryInput } from "@/validators/admin.schema";

function computeUtilizationPercent(allocated: number, quota: number): number {
  if (quota <= 0) {
    return 0;
  }
  return Math.round((allocated / quota) * 1000) / 10;
}

/**
 * Returns live summary metrics from PostgreSQL using the current UTC calendar month
 * and MonthlyProviderUsage as the authoritative source of truth for quota usage.
 */
export async function getDashboardSummary(
  referenceDate?: Date
): Promise<DashboardSummary> {
  const prisma = getPrismaClient();
  const window = getUtcMonthWindow(referenceDate);

  const [
    totalProviders,
    activeProviders,
    totalServices,
    totalLeads,
    allocatedLeads,
    pendingLeads,
    failedLeads,
    totalAssignments,
    quotaAgg,
    usageAgg,
  ] = await Promise.all([
    prisma.provider.count(),
    prisma.provider.count({ where: { isActive: true } }),
    prisma.service.count(),
    prisma.lead.count(),
    prisma.lead.count({ where: { status: LeadStatus.ALLOCATED } }),
    prisma.lead.count({ where: { status: LeadStatus.PENDING_ALLOCATION } }),
    prisma.lead.count({ where: { status: LeadStatus.ALLOCATION_FAILED } }),
    prisma.leadAssignment.count(),
    prisma.provider.aggregate({ _sum: { monthlyLeadQuota: true } }),
    prisma.monthlyProviderUsage.aggregate({
      where: { periodStart: window.periodStart },
      _sum: { allocatedLeadCount: true },
    }),
  ]);

  const totalQuota = quotaAgg._sum.monthlyLeadQuota ?? 0;
  const allocatedCount = usageAgg._sum.allocatedLeadCount ?? 0;
  const remainingQuota = Math.max(0, totalQuota - allocatedCount);

  return {
    totalProviders,
    activeProviders,
    totalServices,
    totalLeads,
    allocatedLeads,
    pendingLeads,
    failedLeads,
    totalAssignments,
    quotaPeriod: {
      periodStart: window.periodStartIso,
      periodEnd: window.periodEndIso,
      allocatedCount,
      totalQuota,
      remainingQuota,
      utilizationPercent: computeUtilizationPercent(allocatedCount, totalQuota),
    },
  };
}

/**
 * Returns all providers with supported services and current UTC month usage read
 * strictly from MonthlyProviderUsage (single batched query with no N+1).
 */
export async function getProviderOverview(
  referenceDate?: Date
): Promise<ProviderOverviewItem[]> {
  const prisma = getPrismaClient();
  const window = getUtcMonthWindow(referenceDate);

  const providers = await prisma.provider.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      monthlyLeadQuota: true,
      providerServices: {
        orderBy: { service: { name: "asc" } },
        select: {
          service: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      monthlyUsages: {
        where: { periodStart: window.periodStart },
        take: 1,
        select: {
          allocatedLeadCount: true,
        },
      },
    },
  });

  return providers.map((provider) => {
    const allocatedCount = provider.monthlyUsages[0]?.allocatedLeadCount ?? 0;
    const remainingQuota = Math.max(0, provider.monthlyLeadQuota - allocatedCount);
    const utilizationPercent = computeUtilizationPercent(
      allocatedCount,
      provider.monthlyLeadQuota
    );

    return {
      id: provider.id,
      name: provider.name,
      email: provider.email,
      isActive: provider.isActive,
      services: provider.providerServices.map((ps) => ps.service),
      monthlyAllocatedLeadCount: allocatedCount,
      monthlyLeadQuota: provider.monthlyLeadQuota,
      remainingQuota,
      utilizationPercent,
      eligibleForNewAllocation: provider.isActive && remainingQuota > 0,
      periodStart: window.periodStartIso,
      periodEnd: window.periodEndIso,
    };
  });
}

function buildLeadWhereClause(
  query: AdminLeadsQueryInput
): Prisma.LeadWhereInput {
  const conditions: Prisma.LeadWhereInput[] = [];

  if (query.search) {
    conditions.push({
      OR: [
        {
          customerName: {
            contains: query.search,
            mode: "insensitive",
          },
        },
        {
          mobileNumber: {
            contains: query.search,
          },
        },
      ],
    });
  }

  if (query.serviceId) {
    conditions.push({ serviceId: query.serviceId });
  }

  if (query.status) {
    conditions.push({ status: query.status });
  }

  if (query.providerId) {
    conditions.push({
      assignments: {
        some: {
          providerId: query.providerId,
        },
      },
    });
  }

  if (query.dateFrom || query.dateTo) {
    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (query.dateFrom) {
      createdAtFilter.gte = new Date(`${query.dateFrom}T00:00:00.000Z`);
    }
    if (query.dateTo) {
      createdAtFilter.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
    }
    conditions.push({ createdAt: createdAtFilter });
  }

  return conditions.length > 0 ? { AND: conditions } : {};
}

/**
 * Queries leads with combined database-side search, filters, sorting, and pagination.
 */
export async function getAdminLeads(
  query: AdminLeadsQueryInput
): Promise<PaginatedResponse<AdminLeadListItem>> {
  const prisma = getPrismaClient();
  const where = buildLeadWhereClause(query);
  const skip = (query.page - 1) * query.pageSize;

  const [totalRecords, rows] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      orderBy: {
        createdAt: query.sort === "oldest" ? "asc" : "desc",
      },
      skip,
      take: query.pageSize,
      select: {
        id: true,
        customerName: true,
        mobileNumber: true,
        city: true,
        description: true,
        createdAt: true,
        status: true,
        allocationFailureReason: true,
        allocationAttemptedAt: true,
        service: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        assignments: {
          orderBy: { provider: { name: "asc" } },
          select: {
            provider: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const totalPages = totalRecords === 0 ? 0 : Math.ceil(totalRecords / query.pageSize);

  const data: AdminLeadListItem[] = rows.map((row) => ({
    id: row.id,
    customerName: row.customerName,
    mobileNumber: row.mobileNumber,
    city: row.city,
    service: row.service,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    allocationFailureReason: row.allocationFailureReason,
    allocationFailureLabel: formatAllocationFailureReason(
      row.allocationFailureReason
    ),
    allocationAttemptedAt: row.allocationAttemptedAt
      ? row.allocationAttemptedAt.toISOString()
      : null,
    assignedProviders: row.assignments.map((a) => a.provider),
  }));

  return {
    success: true,
    data,
    currentPage: query.page,
    pageSize: query.pageSize,
    totalRecords,
    totalPages,
  };
}

/**
 * Returns a single lead with full persisted assignment history, or null if not found.
 */
export async function getAdminLeadDetail(
  leadId: string
): Promise<AdminLeadDetail | null> {
  const prisma = getPrismaClient();

  const row = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      customerName: true,
      mobileNumber: true,
      city: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      status: true,
      allocationFailureReason: true,
      allocationAttemptedAt: true,
      service: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
      assignments: {
        orderBy: { provider: { name: "asc" } },
        select: {
          assignedAt: true,
          status: true,
          provider: {
            select: {
              id: true,
              name: true,
              email: true,
              isActive: true,
            },
          },
        },
      },
    },
  });

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    customerName: row.customerName,
    mobileNumber: row.mobileNumber,
    city: row.city,
    service: row.service,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    status: row.status,
    allocationFailureReason: row.allocationFailureReason,
    allocationFailureLabel: formatAllocationFailureReason(
      row.allocationFailureReason
    ),
    allocationAttemptedAt: row.allocationAttemptedAt
      ? row.allocationAttemptedAt.toISOString()
      : null,
    assignments: row.assignments.map((a) => ({
      providerId: a.provider.id,
      providerName: a.provider.name,
      providerEmail: a.provider.email,
      providerIsActive: a.provider.isActive,
      assignedAt: a.assignedAt.toISOString(),
      status: a.status,
    })),
  };
}

/**
 * Returns minimal service and provider filter lists for the admin leads filter bar.
 */
export async function getLeadFilterOptions(): Promise<LeadFilterOptions> {
  const prisma = getPrismaClient();

  const [services, providers] = await Promise.all([
    prisma.service.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.provider.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, isActive: true },
    }),
  ]);

  return { services, providers };
}
