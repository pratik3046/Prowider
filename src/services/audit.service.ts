import "server-only";
import type { Prisma } from "@prisma/client";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";

export interface AuditLogInput {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Prisma.InputJsonObject;
}

/**
 * Writes an immutable audit log entry. Pass `tx` to commit atomically with the
 * business state change, or omit `tx` for best-effort standalone actions (e.g. login/logout).
 */
export async function recordAuditLog(
  input: AuditLogInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? getPrismaClient();

  try {
    await client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: input.metadata,
      },
    });
  } catch (error) {
    if (tx) {
      throw error;
    }
    logStructured("error", "audit.write_failed", {
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      errorCode: error instanceof Error ? error.name : "UnknownError",
    });
  }
}
