"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import {
  ALL_REALTIME_EVENTS,
  type RealtimeEvent,
  type RealtimeEventName,
} from "@/lib/realtime-events";

export type RealtimeConnectionStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "unavailable";

type EventHandler = (event: RealtimeEvent) => void;

interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  subscribe: (
    events: readonly RealtimeEventName[],
    handler: EventHandler
  ) => () => void;
  disconnect: () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  status: "unavailable",
  subscribe: () => () => undefined,
  disconnect: () => undefined,
});

export function useRealtime() {
  return useContext(RealtimeContext);
}

interface RealtimeProviderProps {
  children: ReactNode;
}

/**
 * Manages a single authenticated Socket.IO connection for the entire admin shell.
 * Prevents duplicate connections across rerenders and listeners, refreshes data
 * automatically on reconnect, and disconnects cleanly on unmount or logout.
 */
export function RealtimeProvider({ children }: RealtimeProviderProps) {
  const router = useRouter();
  const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
  const socketRef = useRef<Socket | null>(null);
  const listenersRef = useRef<Map<RealtimeEventName, Set<EventHandler>>>(
    new Map()
  );
  const hasConnectedOnceRef = useRef(false);
  const disconnectedSinceLastConnectRef = useRef(false);

  const [status, setStatus] = useState<RealtimeConnectionStatus>(() =>
    socketUrl ? "connecting" : "unavailable"
  );

  const subscribe = useCallback(
    (events: readonly RealtimeEventName[], handler: EventHandler) => {
      const registry = listenersRef.current;
      for (const eventName of events) {
        let handlers = registry.get(eventName);
        if (!handlers) {
          handlers = new Set();
          registry.set(eventName, handlers);
        }
        handlers.add(handler);
      }

      return () => {
        for (const eventName of events) {
          const handlers = registry.get(eventName);
          if (handlers) {
            handlers.delete(handler);
            if (handlers.size === 0) {
              registry.delete(eventName);
            }
          }
        }
      };
    },
    []
  );

  const disconnect = useCallback(() => {
    const socket = socketRef.current;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    }
    setStatus("disconnected");
  }, []);

  useEffect(() => {
    if (!socketUrl) {
      return;
    }

    // Avoid duplicate connections in React Strict Mode double-effect invocations.
    if (socketRef.current) {
      return;
    }

    const socket = io(socketUrl, {
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      timeout: 10_000,
    });
    socketRef.current = socket;

    const dispatch = (eventName: RealtimeEventName, payload: RealtimeEvent) => {
      const handlers = listenersRef.current.get(eventName);
      if (!handlers) {
        return;
      }
      for (const handler of handlers) {
        handler(payload);
      }
    };

    socket.on("connect", () => {
      setStatus("connected");

      // On reconnect after a drop, resync from PostgreSQL via authenticated RSC/APIs.
      if (
        hasConnectedOnceRef.current &&
        disconnectedSinceLastConnectRef.current
      ) {
        disconnectedSinceLastConnectRef.current = false;
        const syncEvent: RealtimeEvent = {
          type: "dashboard:refresh",
          scope: "all",
          timestamp: new Date().toISOString(),
        };
        dispatch("dashboard:refresh", syncEvent);
        router.refresh();
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on("disconnect", () => {
      disconnectedSinceLastConnectRef.current = true;
      setStatus("disconnected");
    });

    socket.on("connect_error", () => {
      disconnectedSinceLastConnectRef.current = true;
      setStatus("disconnected");
    });

    socket.on("session:expired", () => {
      disconnect();
      router.replace("/admin/login");
      router.refresh();
    });

    for (const eventName of ALL_REALTIME_EVENTS) {
      socket.on(eventName, (payload: RealtimeEvent) => {
        dispatch(eventName, payload);
      });
    }

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [socketUrl, router, disconnect]);

  return (
    <RealtimeContext.Provider value={{ status, subscribe, disconnect }}>
      {children}
    </RealtimeContext.Provider>
  );
}
