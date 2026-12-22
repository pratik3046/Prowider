import "server-only";
import { PrismaClient } from "@prisma/client";
import { getServerEnv } from "@/lib/env";

const globalForPrisma = globalThis as typeof globalThis & {
  __prowiderPrisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const env = getServerEnv();

  return new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL,
      },
    },
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

/**
 * Returns a process-wide singleton PrismaClient instance.
 * Preserves the instance across Next.js development hot reloads.
 */
export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.__prowiderPrisma) {
    return globalForPrisma.__prowiderPrisma;
  }

  const client = createPrismaClient();

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.__prowiderPrisma = client;
  }

  return client;
}
