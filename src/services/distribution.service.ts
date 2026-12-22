import "server-only";
import { randomUUID } from "node:crypto";
import {
  AllocationFailureReason,
  LeadAssignmentStatus,
  LeadStatus,
  Prisma,
} from "@prisma/client";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";
import { recordAuditLog } from "@/services/audit.service";
import {
  getUtcMonthWindow,
  selectOptionalProvidersRoundRobin,
  SERVICE_ALLOCATION_RULES,
} from "@/services/distribution-rules";
import { enqueueOutboxEvent } from "@/services/outbox.service";

const MAX_ALLOCATION_RETRIES = 5;
const BASE_RETRY_DELAY_MS = 40;
const TX_OPTIONS = {
  maxWait: 30_000,
  timeout: 30_000,
} as const;

export type AllocationOutcome =
  | {
      outcome: "ALLOCATED";
      leadId: string;
      assignedProviderIds: string[];
      cursorProviderId: string | null;
      alreadyAllocated: boolean;
    }
  | {
      outcome: "PENDING_ALLOCATION";
      leadId: string;
      reason: AllocationFailureReason;
    }
  | {
      outcome: "LEAD_NOT_FOUND";
      leadId: string;
    };

export interface AllocateLeadHooks {
  afterQuotaReserved?: () => Promise<void> | void;
  afterAssignmentsCreated?: () => Promise<void> | void;
  beforeCommit?: () => Promise<void> | void;
}

export interface AllocateLeadOptions {
  /**
   * Optional reference date for determining the UTC calendar-month quota window.
   * Intended strictly for internal/automated period-boundary verification.
   */
  referenceDate?: Date;
  /**
   * Optional internal lifecycle hooks for rollback/failure-injection tests.
   * Never passed from HTTP routes or production callers.
   */
  hooks?: AllocateLeadHooks;
}

class RetryableAllocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableAllocationError";
  }
}

interface LockedAllocationStateRow {
  id: string;
  service_id: string;
  last_assigned_provider_id: string | null;
}

interface LockedLeadRow {
  id: string;
  service_id: string;
  status: LeadStatus;
}

interface LockedUsageRow {
  provider_id: string;
  allocated_lead_count: number;
}

function isRetryableTransactionError(error: unknown): boolean {
  if (error instanceof RetryableAllocationError) {
    return true;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034" || error.code === "P2028") {
      return true;
    }
  }

  const message = error instanceof Error ? error.message : "";
  return (
    message.includes("40001") ||
    message.includes("40P01") ||
    message.toLowerCase().includes("deadlock detected") ||
    message.toLowerCase().includes("could not serialize access")
  );
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const exponential = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * BASE_RETRY_DELAY_MS);
  await new Promise((resolve) => setTimeout(resolve, exponential + jitter));
}

async function recordFailureOutsideTransaction(
  leadId: string,
  reason: AllocationFailureReason
): Promise<void> {
  try {
    const prisma = getPrismaClient();
    await prisma.lead.updateMany({
      where: {
        id: leadId,
        status: LeadStatus.PENDING_ALLOCATION,
      },
      data: {
        allocationFailureReason: reason,
        allocationAttemptedAt: new Date(),
      },
    });
  } catch {
    // Avoid throwing a secondary error while recording a failure reason.
  }
}

async function persistPendingReason(
  tx: Prisma.TransactionClient,
  leadId: string,
  serviceId: string,
  reason: AllocationFailureReason,
  attemptedAt: Date
): Promise<AllocationOutcome> {
  await tx.lead.update({
    where: { id: leadId },
    data: {
      status: LeadStatus.PENDING_ALLOCATION,
      allocationFailureReason: reason,
      allocationAttemptedAt: attemptedAt,
    },
  });

  await enqueueOutboxEvent(tx, {
    eventType: "lead:pending",
    aggregateType: "LEAD",
    aggregateId: leadId,
    payload: {
      type: "lead:pending",
      leadId,
      serviceId,
      reason,
      timestamp: attemptedAt.toISOString(),
    },
  });

  await recordAuditLog(
    {
      action: "allocation.pending",
      resourceType: "LEAD",
      resourceId: leadId,
      metadata: { serviceId, reason },
    },
    tx
  );

  return {
    outcome: "PENDING_ALLOCATION",
    leadId,
    reason,
  };
}

/**
 * Atomically allocates a lead to exactly 3 distinct eligible providers using
 * service-specific mandatory rules, UTC monthly quotas, and persistent round-robin rotation.
 *
 * Lock acquisition hierarchy (strictly acyclic across all services):
 *   1. allocation_states (by service_id)
 *   2. leads (by lead_id)
 *   3. monthly_provider_usages (sorted ascending by provider_id)
 */
export async function allocateLead(
  leadId: string,
  options: AllocateLeadOptions = {}
): Promise<AllocationOutcome> {
  const prisma = getPrismaClient();
  const window = getUtcMonthWindow(options.referenceDate);

  // Initial non-locking lookup to determine service_id for consistent lock ordering.
  const leadMeta = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      serviceId: true,
      status: true,
      service: {
        select: {
          slug: true,
          isActive: true,
        },
      },
    },
  });

  if (!leadMeta) {
    return { outcome: "LEAD_NOT_FOUND", leadId };
  }

  if (leadMeta.status === LeadStatus.ALLOCATED) {
    const existing = await prisma.leadAssignment.findMany({
      where: { leadId },
      select: { providerId: true },
    });
    return {
      outcome: "ALLOCATED",
      leadId,
      assignedProviderIds: existing.map((a) => a.providerId),
      cursorProviderId: null,
      alreadyAllocated: true,
    };
  }

  const rule = SERVICE_ALLOCATION_RULES[leadMeta.service.slug];
  if (!rule || !leadMeta.service.isActive) {
    await recordFailureOutsideTransaction(
      leadId,
      AllocationFailureReason.PROVIDER_SERVICE_MISMATCH
    );
    logStructured("warn", "allocation.pending", {
      leadId,
      serviceId: leadMeta.serviceId,
      reason: AllocationFailureReason.PROVIDER_SERVICE_MISMATCH,
    });
    return {
      outcome: "PENDING_ALLOCATION",
      leadId,
      reason: AllocationFailureReason.PROVIDER_SERVICE_MISMATCH,
    };
  }

  const configuredEmails = Array.from(
    new Set([...rule.mandatoryProviderEmails, ...rule.optionalProviderEmails])
  );

  // Pre-ensure the service AllocationState row exists outside the lock window (idempotent).
  await prisma.$executeRaw`
    INSERT INTO allocation_states (id, service_id, last_assigned_provider_id, created_at, updated_at)
    VALUES (${randomUUID()}, ${leadMeta.serviceId}, NULL, NOW(), NOW())
    ON CONFLICT (service_id) DO NOTHING
  `;

  for (let attempt = 0; attempt < MAX_ALLOCATION_RETRIES; attempt++) {
    try {
      const result = await prisma.$transaction(async (tx): Promise<AllocationOutcome> => {
        const now = new Date();

        // 1. Lock AllocationState for this service.
        const lockedStates = await tx.$queryRaw<LockedAllocationStateRow[]>`
          SELECT id, service_id, last_assigned_provider_id
          FROM allocation_states
          WHERE service_id = ${leadMeta.serviceId}
          FOR UPDATE
        `;

        const allocationState = lockedStates[0];
        if (!allocationState) {
          throw new RetryableAllocationError("AllocationState row missing after insert.");
        }

        // 2. Lock the lead row and verify it is still eligible for allocation.
        const lockedLeads = await tx.$queryRaw<LockedLeadRow[]>`
          SELECT id, service_id, status
          FROM leads
          WHERE id = ${leadId}
          FOR UPDATE
        `;

        const lead = lockedLeads[0];
        if (!lead) {
          return { outcome: "LEAD_NOT_FOUND", leadId };
        }

        if (lead.status === LeadStatus.ALLOCATED) {
          const existing = await tx.leadAssignment.findMany({
            where: { leadId },
            select: { providerId: true },
          });
          return {
            outcome: "ALLOCATED",
            leadId,
            assignedProviderIds: existing.map((a) => a.providerId),
            cursorProviderId: allocationState.last_assigned_provider_id,
            alreadyAllocated: true,
          };
        }

        if (lead.service_id !== leadMeta.serviceId) {
          return persistPendingReason(
            tx,
            leadId,
            lead.service_id,
            AllocationFailureReason.PROVIDER_SERVICE_MISMATCH,
            now
          );
        }

        // 3. Load all candidate providers, service memberships, and any existing assignments in batched queries.
        const [providers, existingAssignments] = await Promise.all([
          tx.provider.findMany({
            where: { email: { in: configuredEmails } },
            select: {
              id: true,
              email: true,
              isActive: true,
              monthlyLeadQuota: true,
              providerServices: {
                where: { serviceId: lead.service_id },
                select: { id: true },
              },
            },
          }),
          tx.leadAssignment.findMany({
            where: { leadId },
            select: { providerId: true },
          }),
        ]);

        const providerByEmail = new Map(providers.map((p) => [p.email, p]));
        const alreadyAssignedIds = new Set(
          existingAssignments.map((a) => a.providerId)
        );

        // Ensure mandatory providers exist and offer the requested service.
        const mandatoryProviders = [];
        for (const email of rule.mandatoryProviderEmails) {
          const provider = providerByEmail.get(email);
          if (!provider || provider.providerServices.length === 0) {
            return persistPendingReason(
              tx,
              leadId,
              lead.service_id,
              AllocationFailureReason.PROVIDER_SERVICE_MISMATCH,
              now
            );
          }
          if (!provider.isActive) {
            return persistPendingReason(
              tx,
              leadId,
              lead.service_id,
              AllocationFailureReason.MANDATORY_PROVIDER_INACTIVE,
              now
            );
          }
          if (alreadyAssignedIds.has(provider.id)) {
            return persistPendingReason(
              tx,
              leadId,
              lead.service_id,
              AllocationFailureReason.UNKNOWN_ALLOCATION_ERROR,
              now
            );
          }
          mandatoryProviders.push(provider);
        }

        // 4. Batch-ensure missing monthly usage rows in a single round trip, then lock in ascending provider_id order.
        const sortedCandidateIds = providers
          .map((p) => p.id)
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

        if (sortedCandidateIds.length > 0) {
          const generatedIds = sortedCandidateIds.map(() => randomUUID());
          await tx.$executeRaw`
            INSERT INTO monthly_provider_usages (
              id,
              provider_id,
              period_start,
              period_end,
              allocated_lead_count,
              created_at,
              updated_at
            )
            SELECT
              v.id,
              v.provider_id,
              ${window.periodStartIso}::date,
              ${window.periodEndIso}::date,
              0,
              NOW(),
              NOW()
            FROM UNNEST(${generatedIds}::text[], ${sortedCandidateIds}::text[])
              AS v(id, provider_id)
            ON CONFLICT (provider_id, period_start) DO NOTHING
          `;
        }

        const lockedUsages =
          sortedCandidateIds.length > 0
            ? await tx.$queryRaw<LockedUsageRow[]>`
                SELECT provider_id, allocated_lead_count
                FROM monthly_provider_usages
                WHERE period_start = ${window.periodStartIso}::date
                  AND provider_id = ANY(${sortedCandidateIds}::text[])
                ORDER BY provider_id ASC
                FOR UPDATE
              `
            : [];

        const usageByProviderId = new Map(
          lockedUsages.map((u) => [u.provider_id, u.allocated_lead_count])
        );

        // 5. Verify mandatory providers have remaining monthly quota under the lock.
        for (const provider of mandatoryProviders) {
          const used = usageByProviderId.get(provider.id) ?? 0;
          if (provider.monthlyLeadQuota <= 0 || used >= provider.monthlyLeadQuota) {
            return persistPendingReason(
              tx,
              leadId,
              lead.service_id,
              AllocationFailureReason.MANDATORY_PROVIDER_QUOTA_EXHAUSTED,
              now
            );
          }
        }

        // 6. Build ordered optional pool and select via persistent round-robin rotation.
        const mandatoryIds = new Set(mandatoryProviders.map((p) => p.id));
        const optionalCandidates = rule.optionalProviderEmails.map((email) => {
          const provider = providerByEmail.get(email);
          if (!provider) {
            return { id: `missing:${email}`, eligible: false };
          }
          const used = usageByProviderId.get(provider.id) ?? 0;
          const offersService = provider.providerServices.length > 0;
          const hasQuota =
            provider.monthlyLeadQuota > 0 && used < provider.monthlyLeadQuota;
          const eligible =
            provider.isActive &&
            offersService &&
            hasQuota &&
            !mandatoryIds.has(provider.id) &&
            !alreadyAssignedIds.has(provider.id);

          return { id: provider.id, eligible };
        });

        const selectedOptionalIds = selectOptionalProvidersRoundRobin(
          optionalCandidates,
          allocationState.last_assigned_provider_id,
          rule.optionalCount
        );

        if (selectedOptionalIds.length !== rule.optionalCount) {
          return persistPendingReason(
            tx,
            leadId,
            lead.service_id,
            AllocationFailureReason.INSUFFICIENT_OPTIONAL_PROVIDERS,
            now
          );
        }

        // 7. Enforce the exact-count and distinct-provider invariants before writing.
        const selectedProviderIds = [
          ...mandatoryProviders.map((p) => p.id),
          ...selectedOptionalIds,
        ];
        const uniqueSelectedIds = new Set(selectedProviderIds);

        if (
          selectedProviderIds.length !== rule.totalRequired ||
          uniqueSelectedIds.size !== rule.totalRequired
        ) {
          return persistPendingReason(
            tx,
            leadId,
            lead.service_id,
            AllocationFailureReason.UNKNOWN_ALLOCATION_ERROR,
            now
          );
        }

        const providerById = new Map(providers.map((p) => [p.id, p]));
        const sortedSelectedIds = [...uniqueSelectedIds].sort((a, b) =>
          a < b ? -1 : a > b ? 1 : 0
        );

        // 8. Atomically reserve one quota unit per selected provider in a single conditional UPDATE.
        const selectedQuotas = sortedSelectedIds.map((providerId) => {
          const provider = providerById.get(providerId);
          if (!provider) {
            throw new RetryableAllocationError(
              "Selected provider missing during quota update."
            );
          }
          return provider.monthlyLeadQuota;
        });

        const updatedRows = await tx.$queryRaw<Array<{ provider_id: string }>>`
          UPDATE monthly_provider_usages AS u
          SET allocated_lead_count = u.allocated_lead_count + 1,
              updated_at = NOW()
          FROM UNNEST(${sortedSelectedIds}::text[], ${selectedQuotas}::int[])
            AS v(provider_id, quota)
          WHERE u.provider_id = v.provider_id
            AND u.period_start = ${window.periodStartIso}::date
            AND u.allocated_lead_count < v.quota
          RETURNING u.provider_id
        `;

        if (updatedRows.length !== rule.totalRequired) {
          throw new RetryableAllocationError(
            "Conditional monthly quota increment affected unexpected row count."
          );
        }

        if (options.hooks?.afterQuotaReserved) {
          await options.hooks.afterQuotaReserved();
        }

        // 9. Create exactly 3 LeadAssignment rows.
        const assignmentResult = await tx.leadAssignment.createMany({
          data: selectedProviderIds.map((providerId) => ({
            leadId,
            providerId,
            assignedAt: now,
            status: LeadAssignmentStatus.ASSIGNED,
          })),
        });

        if (assignmentResult.count !== rule.totalRequired) {
          throw new RetryableAllocationError(
            "LeadAssignment insert count did not match required allocation count."
          );
        }

        if (options.hooks?.afterAssignmentsCreated) {
          await options.hooks.afterAssignmentsCreated();
        }

        // 10. Advance the persistent round-robin cursor to the last selected optional provider.
        const newCursorProviderId =
          selectedOptionalIds[selectedOptionalIds.length - 1] ?? null;

        await tx.allocationState.update({
          where: { serviceId: lead.service_id },
          data: {
            lastAssignedProviderId: newCursorProviderId,
          },
        });

        // 11. Mark the lead ALLOCATED, enqueue outbox event, and write audit log atomically.
        await tx.lead.update({
          where: { id: leadId },
          data: {
            status: LeadStatus.ALLOCATED,
            allocationFailureReason: null,
            allocationAttemptedAt: now,
          },
        });

        await enqueueOutboxEvent(tx, {
          eventType: "lead:allocated",
          aggregateType: "LEAD",
          aggregateId: leadId,
          payload: {
            type: "lead:allocated",
            leadId,
            serviceId: lead.service_id,
            providerIds: selectedProviderIds,
            timestamp: now.toISOString(),
          },
        });

        await recordAuditLog(
          {
            action: "allocation.succeeded",
            resourceType: "LEAD",
            resourceId: leadId,
            metadata: {
              serviceId: lead.service_id,
              providerIds: selectedProviderIds,
              periodStart: window.periodStartIso,
            },
          },
          tx
        );

        if (options.hooks?.beforeCommit) {
          await options.hooks.beforeCommit();
        }

        return {
          outcome: "ALLOCATED",
          leadId,
          assignedProviderIds: selectedProviderIds,
          cursorProviderId: newCursorProviderId,
          alreadyAllocated: false,
        };
      }, TX_OPTIONS);

      // Transaction has committed; log outcome outside the DB transaction.
      if (result.outcome === "ALLOCATED" && !result.alreadyAllocated) {
        logStructured("info", "allocation.succeeded", {
          leadId: result.leadId,
          serviceId: leadMeta.serviceId,
          providerIds: result.assignedProviderIds,
          periodStart: window.periodStartIso,
          attempt: attempt + 1,
        });
      }

      return result;
    } catch (error) {
      const errorCode =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : error instanceof Error
            ? error.name
            : "UnknownError";

      if (isRetryableTransactionError(error) && attempt < MAX_ALLOCATION_RETRIES - 1) {
        logStructured("warn", "allocation.retry", {
          leadId,
          serviceId: leadMeta.serviceId,
          attempt: attempt + 1,
          errorCode,
        });
        await sleepWithJitter(attempt);
        continue;
      }

      const reason = isRetryableTransactionError(error)
        ? AllocationFailureReason.ALLOCATION_CONCURRENCY_FAILURE
        : AllocationFailureReason.UNKNOWN_ALLOCATION_ERROR;

      logStructured("error", "allocation.failed", {
        leadId,
        serviceId: leadMeta.serviceId,
        reason,
        errorCode,
        attempt: attempt + 1,
      });

      await recordFailureOutsideTransaction(leadId, reason);
      return {
        outcome: "PENDING_ALLOCATION",
        leadId,
        reason,
      };
    }
  }

  await recordFailureOutsideTransaction(
    leadId,
    AllocationFailureReason.ALLOCATION_CONCURRENCY_FAILURE
  );
  return {
    outcome: "PENDING_ALLOCATION",
    leadId,
    reason: AllocationFailureReason.ALLOCATION_CONCURRENCY_FAILURE,
  };
}
