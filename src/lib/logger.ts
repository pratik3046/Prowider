import "server-only";

export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogContext {
  requestId?: string;
  leadId?: string;
  serviceId?: string;
  providerId?: string;
  providerIds?: string[];
  paymentId?: string;
  subscriptionId?: string;
  webhookEventId?: string;
  attempt?: number;
  outcome?: string;
  reason?: string;
  errorCode?: string;
  durationMs?: number;
  periodStart?: string;
  [key: string]: unknown;
}

const REDACTED_KEYS = new Set([
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "secret",
  "webhookSecret",
  "mobileNumber",
  "mobile",
  "description",
  "authorization",
  "cookie",
]);

function sanitizeContext(
  context: StructuredLogContext
): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(context)) {
    if (value === undefined) {
      continue;
    }
    if (REDACTED_KEYS.has(key)) {
      safe[key] = "[REDACTED]";
      continue;
    }
    safe[key] = value;
  }
  return safe;
}

/**
 * Emits single-line structured JSON logs with automatic redaction of sensitive keys.
 * Never logs passwords, tokens, secrets, raw mobile numbers, or customer descriptions.
 */
export function logStructured(
  level: LogLevel,
  event: string,
  context: StructuredLogContext = {}
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...sanitizeContext(context),
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
