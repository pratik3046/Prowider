import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  PaymentStatus,
  Prisma,
  SubscriptionStatus,
  WebhookEventStatus,
} from "@prisma/client";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";
import { getSubscriptionPlan } from "@/lib/subscription-plans";
import { recordAuditLog } from "@/services/audit.service";
import { enqueueOutboxEvent } from "@/services/outbox.service";
import type { PaginatedResponse } from "@/types/admin";
import type {
  AdminPaymentDetail,
  AdminPaymentListItem,
  SubscribeResponseData,
} from "@/types/payment";
import type {
  AdminPaymentsQueryInput,
  PaymentWebhookInput,
} from "@/validators/payment.schema";

const TX_OPTIONS = {
  maxWait: 20_000,
  timeout: 25_000,
} as const;

const MAX_WEBHOOK_RETRIES = 4;
const BASE_RETRY_DELAY_MS = 40;

function isRetryableWebhookTxError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034" || error.code === "P2028") {
      return true;
    }
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    msg.includes("40001") ||
    msg.includes("40p01") ||
    msg.includes("deadlock detected") ||
    msg.includes("could not serialize access")
  );
}

async function sleepWithJitter(attempt: number): Promise<void> {
  const delay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * BASE_RETRY_DELAY_MS);
  await new Promise((resolve) => setTimeout(resolve, delay + jitter));
}

export const SIMULATED_PAYMENT_METHOD = "SIMULATED_WEBHOOK";

export type SubscribeResult =
  | { ok: true; data: SubscribeResponseData }
  | { ok: false; code: "INVALID_PLAN" | "PROVIDER_NOT_FOUND" };

export type WebhookProcessingResult =
  | {
      status: 200;
      outcome:
        | "ACTIVATED"
        | "MARKED_FAILED"
        | "DUPLICATE_EVENT"
        | "ALREADY_SUCCEEDED"
        | "ALREADY_FAILED";
      message: string;
    }
  | {
      status: 400 | 404 | 409;
      outcome:
        | "PAYMENT_NOT_FOUND"
        | "AMOUNT_CURRENCY_MISMATCH"
        | "INVALID_TRANSITION";
      message: string;
    };

interface LockedPaymentRow {
  id: string;
  provider_id: string;
  subscription_id: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  external_reference: string | null;
  webhook_event_id: string | null;
}

interface LockedSubscriptionRow {
  id: string;
  plan_code: string;
  status: SubscriptionStatus;
  start_date: Date | null;
  expiry_date: Date | null;
}

function generateInternalPaymentReference(): string {
  return `pay_sim_${randomBytes(16).toString("hex")}`;
}

function hashRawPayload(rawBody: string): string {
  return createHash("sha256").update(rawBody, "utf8").digest("hex");
}

/**
 * Initiates a PENDING subscription and INITIATED payment atomically using server-side plan pricing.
 * Never activates the subscription at this stage.
 */
export async function createPendingSubscriptionAndPayment(params: {
  providerId: string;
  planCode: string;
}): Promise<SubscribeResult> {
  const plan = getSubscriptionPlan(params.planCode);
  if (!plan) {
    return { ok: false, code: "INVALID_PLAN" };
  }

  const prisma = getPrismaClient();
  const provider = await prisma.provider.findUnique({
    where: { id: params.providerId },
    select: { id: true },
  });

  if (!provider) {
    return { ok: false, code: "PROVIDER_NOT_FOUND" };
  }

  const internalReference = generateInternalPaymentReference();

  const created = await prisma.$transaction(async (tx) => {
    const subscription = await tx.subscription.create({
      data: {
        providerId: provider.id,
        planCode: plan.code,
        planName: plan.name,
        amount: plan.amount,
        currency: plan.currency,
        billingInterval: plan.billingInterval,
        status: SubscriptionStatus.PENDING,
        startDate: null,
        expiryDate: null,
      },
      select: {
        id: true,
        providerId: true,
        planCode: true,
        planName: true,
        amount: true,
        currency: true,
        billingInterval: true,
        status: true,
      },
    });

    const payment = await tx.payment.create({
      data: {
        providerId: provider.id,
        subscriptionId: subscription.id,
        internalReference,
        amount: plan.amount,
        currency: plan.currency,
        status: PaymentStatus.INITIATED,
        paymentMethod: SIMULATED_PAYMENT_METHOD,
      },
      select: {
        id: true,
        internalReference: true,
        amount: true,
        currency: true,
        status: true,
        paymentMethod: true,
      },
    });

    return { subscription, payment };
  }, TX_OPTIONS);

  logStructured("info", "payment.initiated", {
    providerId: params.providerId,
    subscriptionId: created.subscription.id,
    paymentId: created.payment.id,
  });

  return {
    ok: true,
    data: {
      subscription: created.subscription,
      payment: created.payment,
      simulationMode: true,
    },
  };
}

/**
 * Processes a signature-verified payment webhook atomically with database-backed idempotency.
 *
 * State transition guarantees:
 *   INITIATED -> SUCCESS   (activates PENDING subscription, sets startDate & expiryDate)
 *   INITIATED -> FAILED    (marks PENDING subscription FAILED, keeps dates null)
 *   SUCCESS   -> SUCCESS   (idempotent no-op, never extends expiryDate)
 *   SUCCESS   -> FAILED    (safely ignored, never downgrades a successful payment)
 *   FAILED    -> FAILED    (idempotent no-op)
 *   FAILED    -> SUCCESS   (rejected with 409, preserves failed history)
 */
export async function processPaymentWebhook(params: {
  event: PaymentWebhookInput;
  rawBody: string;
  hooks?: { beforeCommit?: () => Promise<void> | void };
}): Promise<WebhookProcessingResult> {
  const { event, rawBody, hooks } = params;
  const prisma = getPrismaClient();
  const payloadHash = hashRawPayload(rawBody);

  for (let attempt = 0; attempt < MAX_WEBHOOK_RETRIES; attempt++) {
    try {
      const result = await prisma.$transaction(async (tx): Promise<WebhookProcessingResult> => {
      // 1. Claim unique webhook event ID atomically (blocks same-event concurrent duplicates).
      const claimed = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO webhook_events (
          id,
          event_id,
          event_type,
          internal_reference,
          payload_hash,
          status,
          processed_at
        )
        VALUES (
          ${randomUUID()},
          ${event.eventId},
          ${event.eventType},
          ${event.internalReference},
          ${payloadHash},
          'PROCESSED'::"WebhookEventStatus",
          NOW()
        )
        ON CONFLICT (event_id) DO NOTHING
        RETURNING id
      `;

      if (claimed.length === 0) {
        return {
          status: 200,
          outcome: "DUPLICATE_EVENT",
          message: "Webhook event was already processed.",
        };
      }

      const webhookRecordId = claimed[0]!.id;

      // 2. Lock the payment row (blocks different-event-ID concurrent races on same payment).
      const lockedPayments = await tx.$queryRaw<LockedPaymentRow[]>`
        SELECT
          id,
          provider_id,
          subscription_id,
          amount,
          currency,
          status,
          external_reference,
          webhook_event_id
        FROM payments
        WHERE internal_reference = ${event.internalReference}
        FOR UPDATE
      `;

      const payment = lockedPayments[0];
      if (!payment) {
        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.IGNORED,
            resultMessage: "Payment reference not found.",
          },
        });
        return {
          status: 404,
          outcome: "PAYMENT_NOT_FOUND",
          message: "Payment reference not found.",
        };
      }

      // 3. Verify amount and currency match the authoritative server-created payment record.
      if (
        payment.amount !== event.amount ||
        payment.currency.toUpperCase() !== event.currency.toUpperCase()
      ) {
        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.IGNORED,
            resultMessage: "Amount or currency mismatch.",
          },
        });
        return {
          status: 400,
          outcome: "AMOUNT_CURRENCY_MISMATCH",
          message: "Webhook amount or currency does not match payment record.",
        };
      }

      // 4. Lock the linked subscription row.
      const lockedSubscriptions = await tx.$queryRaw<LockedSubscriptionRow[]>`
        SELECT id, plan_code, status, start_date, expiry_date
        FROM subscriptions
        WHERE id = ${payment.subscription_id}
        FOR UPDATE
      `;

      const subscription = lockedSubscriptions[0];
      if (!subscription) {
        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.IGNORED,
            resultMessage: "Linked subscription not found.",
          },
        });
        return {
          status: 404,
          outcome: "PAYMENT_NOT_FOUND",
          message: "Linked subscription not found.",
        };
      }

      // 5. Enforce terminal-state idempotency and prevent illegal downgrades/upgrades.
      if (payment.status === PaymentStatus.SUCCESS) {
        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.IGNORED,
            resultMessage:
              event.status === "FAILED"
                ? "Ignored failure event after verified success."
                : "Payment already processed as SUCCESS.",
          },
        });
        return {
          status: 200,
          outcome: "ALREADY_SUCCEEDED",
          message:
            event.status === "FAILED"
              ? "Payment was already verified as successful; failure event ignored."
              : "Payment was already processed successfully.",
        };
      }

      if (payment.status === PaymentStatus.FAILED) {
        if (event.status === "FAILED") {
          await tx.webhookEvent.update({
            where: { id: webhookRecordId },
            data: {
              status: WebhookEventStatus.IGNORED,
              resultMessage: "Payment already marked as FAILED.",
            },
          });
          return {
            status: 200,
            outcome: "ALREADY_FAILED",
            message: "Payment was already marked as failed.",
          };
        }

        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.IGNORED,
            resultMessage: "Rejected success event on already-FAILED payment.",
          },
        });
        return {
          status: 409,
          outcome: "INVALID_TRANSITION",
          message: "A failed payment cannot be transitioned to success.",
        };
      }

      // 6. Apply transition from INITIATED.
      const now = new Date();
      if (event.status === "SUCCESS") {
        const plan = getSubscriptionPlan(subscription.plan_code);
        const durationDays = plan?.durationDays ?? 30;
        const expiryDate = new Date(now.getTime() + durationDays * 86_400_000);

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.SUCCESS,
            externalReference: event.externalReference ?? payment.external_reference,
            webhookEventId: event.eventId,
          },
        });

        await tx.subscription.update({
          where: { id: subscription.id },
          data: {
            status: SubscriptionStatus.ACTIVE,
            startDate: now,
            expiryDate,
          },
        });

        await tx.webhookEvent.update({
          where: { id: webhookRecordId },
          data: {
            status: WebhookEventStatus.PROCESSED,
            resultMessage: "Payment succeeded and subscription activated.",
          },
        });

        await enqueueOutboxEvent(tx, {
          eventType: "payment:success",
          aggregateType: "PAYMENT",
          aggregateId: payment.id,
          payload: {
            type: "payment:success",
            paymentId: payment.id,
            subscriptionId: subscription.id,
            providerId: payment.provider_id,
            webhookEventId: event.eventId,
            timestamp: now.toISOString(),
          },
        });

        await recordAuditLog(
          {
            action: "payment.succeeded",
            resourceType: "PAYMENT",
            resourceId: payment.id,
            metadata: {
              subscriptionId: subscription.id,
              webhookEventId: event.eventId,
            },
          },
          tx
        );

        await recordAuditLog(
          {
            action: "subscription.activated",
            resourceType: "SUBSCRIPTION",
            resourceId: subscription.id,
            metadata: {
              paymentId: payment.id,
              expiryDate: expiryDate.toISOString(),
            },
          },
          tx
        );

        if (hooks?.beforeCommit) {
          await hooks.beforeCommit();
        }

        return {
          status: 200,
          outcome: "ACTIVATED",
          message: "Payment verified and subscription activated.",
        };
      }

      // event.status === "FAILED"
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          externalReference: event.externalReference ?? payment.external_reference,
          webhookEventId: event.eventId,
        },
      });

      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.FAILED,
        },
      });

      await tx.webhookEvent.update({
        where: { id: webhookRecordId },
        data: {
          status: WebhookEventStatus.PROCESSED,
          resultMessage: "Payment failed; subscription remains inactive.",
        },
      });

      await enqueueOutboxEvent(tx, {
        eventType: "payment:failed",
        aggregateType: "PAYMENT",
        aggregateId: payment.id,
        payload: {
          type: "payment:failed",
          paymentId: payment.id,
          subscriptionId: subscription.id,
          providerId: payment.provider_id,
          webhookEventId: event.eventId,
          timestamp: now.toISOString(),
        },
      });

      await recordAuditLog(
        {
          action: "payment.failed",
          resourceType: "PAYMENT",
          resourceId: payment.id,
          metadata: {
            subscriptionId: subscription.id,
            webhookEventId: event.eventId,
          },
        },
        tx
      );

      if (hooks?.beforeCommit) {
        await hooks.beforeCommit();
      }

      return {
        status: 200,
        outcome: "MARKED_FAILED",
        message: "Payment marked as failed; subscription remains inactive.",
      };
    }, TX_OPTIONS);

    logStructured("info", "webhook.processed", {
      webhookEventId: event.eventId,
      outcome: result.outcome,
      attempt: attempt + 1,
    });

    return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        logStructured("info", "webhook.duplicate_detected", {
          webhookEventId: event.eventId,
          errorCode: "P2002",
        });
        return {
          status: 200,
          outcome: "DUPLICATE_EVENT",
          message: "Webhook event was already processed.",
        };
      }

      if (isRetryableWebhookTxError(error) && attempt < MAX_WEBHOOK_RETRIES - 1) {
        logStructured("warn", "webhook.retry", {
          webhookEventId: event.eventId,
          attempt: attempt + 1,
          errorCode:
            error instanceof Prisma.PrismaClientKnownRequestError
              ? error.code
              : error instanceof Error
                ? error.name
                : "UnknownError",
        });
        await sleepWithJitter(attempt);
        continue;
      }

      throw error;
    }
  }

  throw new Error("Webhook transaction retries exhausted.");
}

function buildPaymentsWhereClause(
  query: AdminPaymentsQueryInput
): Prisma.PaymentWhereInput {
  const conditions: Prisma.PaymentWhereInput[] = [];

  if (query.search) {
    conditions.push({
      internalReference: {
        contains: query.search,
        mode: "insensitive",
      },
    });
  }

  if (query.providerId) {
    conditions.push({ providerId: query.providerId });
  }

  if (query.status) {
    conditions.push({ status: query.status });
  }

  if (query.dateFrom || query.dateTo) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (query.dateFrom) {
      createdAt.gte = new Date(`${query.dateFrom}T00:00:00.000Z`);
    }
    if (query.dateTo) {
      createdAt.lte = new Date(`${query.dateTo}T23:59:59.999Z`);
    }
    conditions.push({ createdAt });
  }

  return conditions.length > 0 ? { AND: conditions } : {};
}

export async function getAdminPayments(
  query: AdminPaymentsQueryInput
): Promise<PaginatedResponse<AdminPaymentListItem>> {
  const prisma = getPrismaClient();
  const where = buildPaymentsWhereClause(query);
  const skip = (query.page - 1) * query.pageSize;

  const [totalRecords, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.pageSize,
      select: {
        id: true,
        internalReference: true,
        externalReference: true,
        amount: true,
        currency: true,
        status: true,
        paymentMethod: true,
        webhookEventId: true,
        createdAt: true,
        updatedAt: true,
        provider: {
          select: { id: true, name: true, email: true },
        },
        subscription: {
          select: {
            id: true,
            planCode: true,
            planName: true,
            billingInterval: true,
            status: true,
            startDate: true,
            expiryDate: true,
          },
        },
      },
    }),
  ]);

  const totalPages =
    totalRecords === 0 ? 0 : Math.ceil(totalRecords / query.pageSize);

  return {
    success: true,
    data: rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      subscription: {
        ...row.subscription,
        startDate: row.subscription.startDate
          ? row.subscription.startDate.toISOString()
          : null,
        expiryDate: row.subscription.expiryDate
          ? row.subscription.expiryDate.toISOString()
          : null,
      },
    })),
    currentPage: query.page,
    pageSize: query.pageSize,
    totalRecords,
    totalPages,
  };
}

export async function getAdminPaymentDetail(
  paymentId: string
): Promise<AdminPaymentDetail | null> {
  const prisma = getPrismaClient();

  const row = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      internalReference: true,
      externalReference: true,
      amount: true,
      currency: true,
      status: true,
      paymentMethod: true,
      webhookEventId: true,
      createdAt: true,
      updatedAt: true,
      provider: {
        select: { id: true, name: true, email: true },
      },
      subscription: {
        select: {
          id: true,
          planCode: true,
          planName: true,
          billingInterval: true,
          status: true,
          startDate: true,
          expiryDate: true,
        },
      },
    },
  });

  if (!row) {
    return null;
  }

  const webhookEvents = await prisma.webhookEvent.findMany({
    where: { internalReference: row.internalReference },
    orderBy: { processedAt: "desc" },
    select: {
      id: true,
      eventId: true,
      eventType: true,
      status: true,
      resultMessage: true,
      processedAt: true,
    },
  });

  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    subscription: {
      ...row.subscription,
      startDate: row.subscription.startDate
        ? row.subscription.startDate.toISOString()
        : null,
      expiryDate: row.subscription.expiryDate
        ? row.subscription.expiryDate.toISOString()
        : null,
    },
    webhookEvents: webhookEvents.map((e) => ({
      ...e,
      processedAt: e.processedAt.toISOString(),
    })),
  };
}
