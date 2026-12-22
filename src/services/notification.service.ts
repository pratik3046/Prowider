import "server-only";
import { NotificationChannel, NotificationStatus } from "@prisma/client";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";
import { sanitizeErrorMessage } from "@/lib/retry-policy";

export interface NotificationDeliveryRequest {
  outboxEventId: string;
  recipientType: "PROVIDER" | "ADMIN";
  recipientId: string;
  eventType: string;
}

export interface NotificationAdapter {
  readonly isSimulated: boolean;
  send(request: NotificationDeliveryRequest): Promise<void>;
}

/**
 * Simulated notification adapter for local development and reliability testing.
 * No real email or SMS messages are sent.
 */
const simulatedLogAdapter: NotificationAdapter = {
  isSimulated: true,
  async send(request) {
    logStructured("info", "notification.simulated_sent", {
      outboxEventId: request.outboxEventId,
      recipientType: request.recipientType,
      recipientId: request.recipientId,
      eventType: request.eventType,
      simulated: true,
    });
  },
};

/**
 * Sends a notification idempotently for a given (outboxEventId, recipientType, recipientId, channel).
 * A notification failure is tracked in NotificationLog and never rolls back lead allocation or quota.
 */
export async function deliverNotificationIdempotent(
  request: NotificationDeliveryRequest,
  adapter: NotificationAdapter = simulatedLogAdapter
): Promise<{ sent: boolean; skippedDuplicate: boolean }> {
  const prisma = getPrismaClient();
  const channel = NotificationChannel.SIMULATED_LOG;

  const existing = await prisma.notificationLog.findUnique({
    where: {
      outboxEventId_recipientType_recipientId_channel: {
        outboxEventId: request.outboxEventId,
        recipientType: request.recipientType,
        recipientId: request.recipientId,
        channel,
      },
    },
    select: { id: true, status: true },
  });

  if (existing && existing.status === NotificationStatus.SENT) {
    return { sent: true, skippedDuplicate: true };
  }

  const record =
    existing ??
    (await prisma.notificationLog.create({
      data: {
        outboxEventId: request.outboxEventId,
        recipientType: request.recipientType,
        recipientId: request.recipientId,
        channel,
        status: NotificationStatus.PENDING,
        attempts: 0,
      },
      select: { id: true, status: true },
    }));

  try {
    await adapter.send(request);
    await prisma.notificationLog.update({
      where: { id: record.id },
      data: {
        status: NotificationStatus.SENT,
        attempts: { increment: 1 },
        sentAt: new Date(),
        lastError: null,
      },
    });
    return { sent: true, skippedDuplicate: false };
  } catch (error) {
    const safeError = sanitizeErrorMessage(error);
    await prisma.notificationLog.update({
      where: { id: record.id },
      data: {
        status: NotificationStatus.FAILED,
        attempts: { increment: 1 },
        lastError: safeError,
      },
    });
    throw error;
  }
}
