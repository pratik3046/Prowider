import "server-only";
import {
  realtimeEventSchema,
  type RealtimeEvent,
} from "@/lib/realtime-events";

const EMIT_TIMEOUT_MS = 1500;

/**
 * Publishes a validated, minimal real-time event to the standalone Socket.IO server.
 *
 * Must be called strictly AFTER the relevant PostgreSQL transaction commits.
 * Failures are swallowed so realtime unavailability never blocks or rolls back lead persistence.
 */
export async function emitRealtimeEvent(event: RealtimeEvent): Promise<boolean> {
  const internalUrl = process.env.REALTIME_INTERNAL_URL?.trim();
  const internalSecret = process.env.REALTIME_INTERNAL_SECRET?.trim();

  if (!internalUrl || !internalSecret) {
    return false;
  }

  const parsed = realtimeEventSchema.safeParse(event);
  if (!parsed.success) {
    console.error("Rejected invalid realtime event payload.");
    return false;
  }

  const endpoint = `${internalUrl.replace(/\/+$/, "")}/internal/events`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMIT_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": internalSecret,
      },
      body: JSON.stringify(parsed.data),
      signal: controller.signal,
      cache: "no-store",
    });

    return response.ok;
  } catch {
    // Realtime server may be offline or unreachable; PostgreSQL remains the source of truth.
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Schedules one or more post-commit realtime events without delaying the caller's HTTP response.
 */
export function publishRealtimeEventsAsync(events: RealtimeEvent[]): void {
  if (events.length === 0) {
    return;
  }

  queueMicrotask(() => {
    for (const event of events) {
      void emitRealtimeEvent(event);
    }
  });
}
