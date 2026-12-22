import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  createRealtimeServer,
  type VerifiedSession,
} from "./create-server";

const port = Number(process.env.REALTIME_PORT ?? 4000);
const internalSecret = process.env.REALTIME_INTERNAL_SECRET?.trim();
const allowedOriginsRaw =
  process.env.ALLOWED_ORIGINS?.trim() || "http://localhost:3000";

if (!process.env.DATABASE_URL) {
  console.error("Missing required environment variable: DATABASE_URL");
  process.exit(1);
}

if (!internalSecret || internalSecret.length < 24) {
  console.error(
    "Missing or weak REALTIME_INTERNAL_SECRET (must be at least 24 characters)."
  );
  process.exit(1);
}

const allowedOrigins = allowedOriginsRaw
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
  errorFormat: "minimal",
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

async function validateSession(token: string): Promise<VerifiedSession | null> {
  if (!token || token.length < 20) {
    return null;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          role: true,
          isActive: true,
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  return {
    userId: session.user.id,
    role: session.user.role,
    expiresAt: session.expiresAt,
    isActive: session.user.isActive,
  };
}

const server = createRealtimeServer({
  allowedOrigins,
  internalSecret,
  validateSession,
});

server.httpServer.listen(port, () => {
  console.log(`Prowider realtime server listening on port ${port}`);
});

async function shutdown(): Promise<void> {
  await server.close().catch(() => undefined);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
