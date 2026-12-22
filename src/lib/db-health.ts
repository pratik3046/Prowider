import "server-only";
import { EnvValidationError } from "@/lib/env";
import { getPrismaClient } from "@/lib/prisma";
import type { DatabaseHealthStatus } from "@/types/database";

/**
 * Performs a safe server-side connectivity check against PostgreSQL.
 * Internal database errors and credentials are never returned to the caller.
 */
export async function checkDatabaseConnection(): Promise<DatabaseHealthStatus> {
  const checkedAt = new Date().toISOString();

  try {
    const prisma = getPrismaClient();
    await prisma.$queryRaw`SELECT 1`;

    return {
      state: "connected",
      message: "PostgreSQL connection verified on the server.",
      checkedAt,
    };
  } catch (error) {
    if (error instanceof EnvValidationError) {
      return {
        state: "unconfigured",
        message:
          "Database environment variables are not configured yet. Add DATABASE_URL and DIRECT_URL to your local .env file.",
        checkedAt,
      };
    }

    return {
      state: "disconnected",
      message:
        "Unable to reach PostgreSQL from the server. Verify your Neon connection configuration and network access.",
      checkedAt,
    };
  }
}
