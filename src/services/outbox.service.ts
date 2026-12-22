import "server-only";
import { randomUUID } from "node:crypto";
import {
  OutboxEventStatus,
  Prisma,
} from "@prisma/client";
import { AppError } from "@/lib/errors";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";
import {
  computeNextAttemptAt,
  OUTBOX_BATCH_SIZE,
  OUTBOX_MAX_ATTEMPTS,
  OUTBOX_STALE_PROCESSING_MS,
  sanitizeErrorMessage,
} from "@/lib/retry-policy";
import { recordAuditLog } from "@/services/audit.service";
import {
  deliverNotificationIdempotent,
  type NotificationAdapter,
} from "@/services/notification.service";

export interface EnqueueOutboxInput {
  eventType: string;
  aggregateType: "LEAD" | "PAYMENT" | "SUBSCRIPTION";
  aggregateId: string;
  payload: Prisma.InputJsonObject;
}

/**
 * Inserts an outbox event strictly inside the caller's database transaction so the event
 * commits or rolls back atomically with the business state change.
 */
export async function enqueueOutboxEvent(
  tx: Prisma.TransactionClient,
  input: EnqueueOutboxInput
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      eventType: input.eventType,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
      status: OutboxEventStatus.PENDING,
      attempts: 0,
      nextAttemptAt: new Date(),
    },
  });
}

interface ClaimedOutboxRow {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: unknown;
  attempts: number;
}

/**
 * Reclaims PROCESSING events whose worker appears to have crashed past the stale threshold.
 */
export async function reclaimStaleProcessingEvents(
  staleBeforeMs: number = OUTBOX_STALE_PROCESSING_MS
): Promise<number> {
  const prisma = getPrismaClient();
  const cutoff = new Date(Date.now() - staleBeforeMs);

  const reclaimed = await prisma.outboxEvent.updateMany({
    where: {
      status: OutboxEventStatus.PROCESSING,
      lockedAt: { lt: cutoff },
    },
    data: {
      status: OutboxEventStatus.PENDING,
      lockedAt: null,
      lockedBy: null,
      nextAttemptAt: new Date(),
      lastError: "Reclaimed after stale PROCESSING lock timeout.",
    },
  });

  if (reclaimed.count > 0) {
    logStructured("warn", "outbox.stale_reclaimed", {
      count: reclaimed.count,
    });
  }

  return reclaimed.count;
}

const OUTBOX_TX_OPTIONS = {
  maxWait: 15_000,
  timeout: 15_000,
} as const;

/**
 * Atomically claims up to `batchSize` eligible PENDING events using SELECT ... FOR UPDATE SKIP LOCKED
 * so concurrent workers can never claim the same event simultaneously.
 */
export async function claimOutboxEvents(
  workerId: string,
  batchSize: number = OUTBOX_BATCH_SIZE
): Promise<ClaimedOutboxRow[]> {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ClaimedOutboxRow[]>`
      WITH candidates AS (
        SELECT id
        FROM outbox_events
        WHERE status = 'PENDING'::"OutboxEventStatus"
          AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at ASC, created_at ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE outbox_events AS o
      SET
        status = 'PROCESSING'::"OutboxEventStatus",
        locked_at = NOW(),
        locked_by = ${workerId},
        attempts = o.attempts + 1,
        updated_at = NOW()
      FROM candidates
      WHERE o.id = candidates.id
      RETURNING
        o.id,
        o.event_type,
        o.aggregate_type,
        o.aggregate_id,
        o.payload,
        o.attempts
    `;

    return rows;
  }, OUTBOX_TX_OPTIONS);
}

async function markDelivered(eventId: string): Promise<void> {
  const prisma = getPrismaClient();
  await prisma.outboxEvent.update({
    where: { id: eventId },
    data: {
      status: OutboxEventStatus.DELIVERED,
      processedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: null,
    },
  });
}

async function markFailedOrRetry(
  event: ClaimedOutboxRow,
  error: unknown,
  permanent: boolean
): Promise<OutboxEventStatus> {
  const prisma = getPrismaClient();
  const safeError = sanitizeErrorMessage(error);
  const nextAttempt =
    permanent || event.attempts >= OUTBOX_MAX_ATTEMPTS
      ? null
      : computeNextAttemptAt(event.attempts);

  const nextStatus = nextAttempt
    ? OutboxEventStatus.PENDING
    : OutboxEventStatus.FAILED;

  await prisma.outboxEvent.update({
    where: { id: event.id },
    data: {
      status: nextStatus,
      nextAttemptAt: nextAttempt ?? new Date(),
      lastError: safeError,
      lockedAt: null,
      lockedBy: null,
    },
  });

  logStructured(
    nextStatus === OutboxEventStatus.FAILED ? "error" : "warn",
    nextStatus === OutboxEventStatus.FAILED
      ? "outbox.exhausted"
      : "outbox.retry_scheduled",
    {
      outboxEventId: event.id,
      eventType: event.event_type,
      attempt: event.attempts,
      reason: safeError,
    }
  );

  return nextStatus;
}

export interface ProcessOutboxOptions {
  workerId?: string;
  batchSize?: number;
  notificationAdapter?: NotificationAdapter;
}

export interface ProcessOutboxSummary {
  reclaimed: number;
  claimed: number;
  delivered: number;
  retried: number;
  failed: number;
}

/**
 * Delivers one claimed batch outside any open database transaction.
 * Guarantees at-least-once delivery for simulated notifications (idempotent via NotificationLog unique key).
 */
export async function processNextOutboxBatch(
  options: ProcessOutboxOptions = {}
): Promise<ProcessOutboxSummary> {
  const workerId = options.workerId ?? `worker_${randomUUID().slice(0, 8)}`;
  const reclaimed = await reclaimStaleProcessingEvents();
  const claimed = await claimOutboxEvents(workerId, options.batchSize);

  let delivered = 0;
  let retried = 0;
  let failed = 0;

  for (const event of claimed) {
    try {
      const payloadObj =
        event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
          ? (event.payload as Record<string, unknown>)
          : {};

      // Dispatch simulated idempotent notification(s) for allocated leads.
      if (
        event.event_type === "lead:allocated" &&
        Array.isArray(payloadObj.providerIds)
      ) {
        for (const providerId of payloadObj.providerIds) {
          if (typeof providerId === "string" && providerId.length > 0) {
            await deliverNotificationIdempotent(
              {
                outboxEventId: event.id,
                recipientType: "PROVIDER",
                recipientId: providerId,
                eventType: event.event_type,
              },
              options.notificationAdapter
            );
          }
        }
      }

      await markDelivered(event.id);
      delivered += 1;
    } catch (error) {
      const isPermanent =
        error instanceof AppError && !error.retryable;
      const nextStatus = await markFailedOrRetry(event, error, isPermanent);
      if (nextStatus === OutboxEventStatus.FAILED) {
        failed += 1;
      } else {
        retried += 1;
      }
    }
  }

  return {
    reclaimed,
    claimed: claimed.length,
    delivered,
    retried,
    failed,
  };
}

export async function listRecoveryJobs(params: {
  status?: OutboxEventStatus;
  page: number;
  pageSize: number;
}) {
  const prisma = getPrismaClient();
  const where: Prisma.OutboxEventWhereInput = params.status
    ? { status: params.status }
    : {};
  const skip = (params.page - 1) * params.pageSize;

  const [totalRecords, counts, rows] = await Promise.all([
    prisma.outboxEvent.count({ where }),
    prisma.outboxEvent.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.outboxEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: params.pageSize,
      select: {
        id: true,
        eventType: true,
        aggregateType: true,
        aggregateId: true,
        status: true,
        attempts: true,
        nextAttemptAt: true,
        lastError: true,
        processedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const summary = {
    PENDING: 0,
    PROCESSING: 0,
    DELIVERED: 0,
    FAILED: 0,
  };
  for (const row of counts) {
    summary[row.status] = row._count._all;
  }

  return {
    success: true as const,
    summary,
    data: rows.map((row) => ({
      ...row,
      nextAttemptAt: row.nextAttemptAt.toISOString(),
      processedAt: row.processedAt ? row.processedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
    currentPage: params.page,
    pageSize: params.pageSize,
    totalRecords,
    totalPages: totalRecords === 0 ? 0 : Math.ceil(totalRecords / params.pageSize),
  };
}

export async function getRecoveryJobDetail(jobId: string) {
  const prisma = getPrismaClient();

  const row = await prisma.outboxEvent.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      eventType: true,
      aggregateType: true,
      aggregateId: true,
      payload: true,
      status: true,
      attempts: true,
      nextAttemptAt: true,
      lastError: true,
      lockedAt: true,
      lockedBy: true,
      processedAt: true,
      createdAt: true,
      updatedAt: true,
      notifications: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          channel: true,
          recipientType: true,
          recipientId: true,
          status: true,
          attempts: true,
          lastError: true,
          sentAt: true,
        },
      },
    },
  });

  if (!row) {
    return null;
  }

  return {
    ...row,
    nextAttemptAt: row.nextAttemptAt.toISOString(),
    lockedAt: row.lockedAt ? row.lockedAt.toISOString() : null,
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    notifications: row.notifications.map((n) => ({
      ...n,
      sentAt: n.sentAt ? n.sentAt.toISOString() : null,
    })),
  };
}

/**
 * Safely resets a FAILED outbox job back to PENDING for immediate retry.
 * Uses SELECT ... FOR UPDATE to prevent concurrent manual retries and records an AuditLog entry.
 */
export async function manualRetryOutboxJob(params: {
  jobId: string;
  actorId: string;
}): Promise<{ id: string; status: OutboxEventStatus }> {
  const prisma = getPrismaClient();

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      Array<{ id: string; status: OutboxEventStatus; attempts: number }>
    >`
      SELECT id, status, attempts
      FROM outbox_events
      WHERE id = ${params.jobId}
      FOR UPDATE
    `;

    const job = locked[0];
    if (!job) {
      throw new AppError({
        code: "RESOURCE_NOT_FOUND",
        message: "Recovery job not found.",
      });
    }

    if (job.status !== OutboxEventStatus.FAILED) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        statusCode: 409,
        message: `Only FAILED jobs can be manually retried (current status: ${job.status}).`,
      });
    }

    const updated = await tx.outboxEvent.update({
      where: { id: job.id },
      data: {
        status: OutboxEventStatus.PENDING,
        attempts: 0,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
      select: { id: true, status: true },
    });

    await recordAuditLog(
      {
        actorId: params.actorId,
        action: "recovery.manual_retry_queued",
        resourceType: "OUTBOX_EVENT",
        resourceId: job.id,
        metadata: {
          previousStatus: job.status,
          previousAttempts: job.attempts,
        },
      },
      tx
    );

    return updated;
  }, OUTBOX_TX_OPTIONS);
}
