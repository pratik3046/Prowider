"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useRealtime } from "@/components/admin/RealtimeProvider";
import type { RealtimeEventName } from "@/lib/realtime-events";

interface DashboardRealtimeSyncProps {
  events: readonly RealtimeEventName[];
  debounceMs?: number;
}

/**
 * Triggers a debounced server-component refresh when subscribed realtime events arrive.
 * Keeps PostgreSQL as the source of truth without duplicating client-side state.
 */
export function DashboardRealtimeSync({
  events,
  debounceMs = 300,
}: DashboardRealtimeSyncProps) {
  const router = useRouter();
  const { subscribe } = useRealtime();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eventsKey = events.join(",");

  useEffect(() => {
    const eventList = eventsKey.split(",") as RealtimeEventName[];
    const unsubscribe = subscribe(eventList, () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        router.refresh();
      }, debounceMs);
    });

    return () => {
      unsubscribe();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [eventsKey, debounceMs, router, subscribe]);

  return null;
}
