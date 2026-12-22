import "server-only";
import { z } from "zod";

const postgresUrlSchema = z
  .string()
  .min(1, "Must be a non-empty PostgreSQL connection URL")
  .refine(
    (value) =>
      value.startsWith("postgres://") || value.startsWith("postgresql://"),
    {
      message: "Must start with postgres:// or postgresql://",
    }
  )
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return Boolean(parsed.hostname);
      } catch {
        return false;
      }
    },
    {
      message: "Must be a valid PostgreSQL connection URL",
    }
  );

const serverEnvSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
  DIRECT_URL: postgresUrlSchema,
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvValidationError extends Error {
  public readonly invalidKeys: readonly string[];

  constructor(invalidKeys: string[]) {
    const uniqueKeys = Array.from(new Set(invalidKeys));
    super(
      `Invalid or missing required server environment variables: ${uniqueKeys.join(", ")}`
    );
    this.name = "EnvValidationError";
    this.invalidKeys = uniqueKeys;
  }
}

let cachedEnv: ServerEnv | null = null;

/**
 * Validates and returns server-only environment variables.
 * Never includes secret values in thrown errors or logs.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    NODE_ENV: process.env.NODE_ENV,
  });

  if (!parsed.success) {
    const invalidKeys = parsed.error.issues.map((issue) =>
      String(issue.path[0] ?? "UNKNOWN")
    );
    throw new EnvValidationError(invalidKeys);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
