/**
 * Centralized bounded retry schedule for outbox events and simulated notifications.
 * Schedule: 5s -> 15s -> 45s -> 2m -> 5m (with light positive jitter).
 */
export const OUTBOX_RETRY_DELAYS_MS: readonly number[] = [
  5_000,
  15_000,
  45_000,
  120_000,
  300_000,
] as const;

export const OUTBOX_MAX_ATTEMPTS = OUTBOX_RETRY_DELAYS_MS.length;
export const OUTBOX_STALE_PROCESSING_MS = 60_000; // Reclaim crashed workers after 60s
export const OUTBOX_WORKER_POLL_INTERVAL_MS = 5_000;
export const OUTBOX_BATCH_SIZE = 10;

export function getNextRetryDelayMs(attemptNumber: number): number | null {
  if (attemptNumber < 1 || attemptNumber > OUTBOX_MAX_ATTEMPTS) {
    return null;
  }
  const base = OUTBOX_RETRY_DELAYS_MS[attemptNumber - 1]!;
  const jitter = Math.floor(Math.random() * Math.min(1_000, Math.floor(base * 0.1)));
  return base + jitter;
}

export function computeNextAttemptAt(
  attemptNumber: number,
  now: Date = new Date()
): Date | null {
  const delayMs = getNextRetryDelayMs(attemptNumber);
  if (delayMs === null) {
    return null;
  }
  return new Date(now.getTime() + delayMs);
}

/**
 * Truncates and strips newlines from error messages before persisting in outbox/audit rows.
 */
export function sanitizeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === "string"
        ? error
        : "Unknown error";

  return raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, 300);
}
