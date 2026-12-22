import { createHash, timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import {
  ADMIN_DASHBOARD_ROOM,
  REALTIME_SESSION_COOKIE_NAME,
  realtimeEventSchema,
} from "../src/lib/realtime-events";

export interface VerifiedSession {
  userId: string;
  role: "ADMIN" | "USER";
  expiresAt: Date;
  isActive: boolean;
}

export type SessionValidator = (
  token: string
) => Promise<VerifiedSession | null>;

export interface RealtimeServerConfig {
  allowedOrigins: readonly string[];
  internalSecret: string;
  validateSession: SessionValidator;
  maxConnectionsPerIp?: number;
  handshakeRateLimitMax?: number;
  handshakeRateLimitWindowMs?: number;
  sessionRevalidationIntervalMs?: number;
}

export interface RealtimeServerHandle {
  httpServer: HttpServer;
  io: SocketIOServer;
  close: () => Promise<void>;
}

const MAX_INTERNAL_BODY_BYTES = 16 * 1024;
const MAX_TIMEOUT_MS = 2_147_483_647;

function extractCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === REALTIME_SESSION_COOKIE_NAME) {
      const value = rest.join("=").trim();
      if (!value) {
        return null;
      }
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }

  return null;
}

function getClientIpHash(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : forwarded?.split(",")[0]?.trim();
  const candidate = raw || req.socket.remoteAddress || "unknown";
  return createHash("sha256").update(candidate).digest("hex").slice(0, 32);
}

function safeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(json);
}

async function readInternalJson(
  req: IncomingMessage
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; message: string }> {
  const contentType = String(req.headers["content-type"] ?? "");
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, status: 415, message: "Content-Type must be application/json." };
  }

  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_INTERNAL_BODY_BYTES) {
      return { ok: false, status: 413, message: "Payload too large." };
    }
    chunks.push(buf);
  }

  if (total === 0) {
    return { ok: false, status: 400, message: "Empty request body." };
  }

  try {
    return {
      ok: true,
      data: JSON.parse(Buffer.concat(chunks).toString("utf8")),
    };
  } catch {
    return { ok: false, status: 400, message: "Invalid JSON." };
  }
}

/**
 * Builds a hardened standalone Socket.IO server with explicit origin checks,
 * PostgreSQL session validation, connection limits, session expiry disconnect,
 * health check (/health), and authenticated internal publish endpoint (/internal/events).
 */
export function createRealtimeServer(
  config: RealtimeServerConfig
): RealtimeServerHandle {
  const allowedOriginSet = new Set(
    config.allowedOrigins.map((origin) => origin.trim().replace(/\/+$/, ""))
  );
  const maxConnectionsPerIp = config.maxConnectionsPerIp ?? 10;
  const handshakeMax = config.handshakeRateLimitMax ?? 30;
  const handshakeWindowMs = config.handshakeRateLimitWindowMs ?? 60_000;
  const revalidationMs = config.sessionRevalidationIntervalMs ?? 60_000;

  const activeByIp = new Map<string, number>();
  const handshakeBuckets = new Map<string, { count: number; resetAt: number }>();
  const startedAt = Date.now();

  const ioRef: { current: SocketIOServer | null } = { current: null };

  const httpServer = createServer(async (req, res) => {
    const url = (req.url ?? "/").split("?")[0];

    if (req.method === "GET" && url === "/health") {
      const room = ioRef.current?.sockets.adapter.rooms.get(ADMIN_DASHBOARD_ROOM);
      sendJson(res, 200, {
        status: "ok",
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        connectedAdmins: room ? room.size : 0,
      });
      return;
    }

    if (req.method === "POST" && url === "/internal/events") {
      const secretHeader = String(req.headers["x-internal-secret"] ?? "");
      if (!safeSecretEqual(secretHeader, config.internalSecret)) {
        sendJson(res, 401, { success: false, message: "Unauthorized." });
        return;
      }

      const body = await readInternalJson(req);
      if (!body.ok) {
        sendJson(res, body.status, { success: false, message: body.message });
        return;
      }

      const parsed = realtimeEventSchema.safeParse(body.data);
      if (!parsed.success) {
        sendJson(res, 400, {
          success: false,
          message: "Invalid realtime event payload.",
        });
        return;
      }

      ioRef.current?.to(ADMIN_DASHBOARD_ROOM).emit(parsed.data.type, parsed.data);
      sendJson(res, 202, { success: true, emitted: parsed.data.type });
      return;
    }

    sendJson(res, 404, { success: false, message: "Not found." });
  });

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.trim().replace(/\/+$/, "");
        if (allowedOriginSet.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed"));
      },
      credentials: true,
      methods: ["GET", "POST"],
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (origin) {
        const normalized = origin.trim().replace(/\/+$/, "");
        if (!allowedOriginSet.has(normalized)) {
          callback("Origin not allowed", false);
          return;
        }
      }

      const ipHash = getClientIpHash(req);
      const now = Date.now();
      const bucket = handshakeBuckets.get(ipHash);
      if (!bucket || bucket.resetAt <= now) {
        handshakeBuckets.set(ipHash, {
          count: 1,
          resetAt: now + handshakeWindowMs,
        });
      } else if (bucket.count >= handshakeMax) {
        callback("Too many connection attempts", false);
        return;
      } else {
        bucket.count += 1;
      }

      const active = activeByIp.get(ipHash) ?? 0;
      if (active >= maxConnectionsPerIp) {
        callback("Connection limit exceeded", false);
        return;
      }

      callback(null, true);
    },
  });
  ioRef.current = io;

  // Authenticate strictly from server-verified HttpOnly session cookie.
  io.use(async (socket, next) => {
    try {
      const token = extractCookieToken(socket.handshake.headers.cookie);
      if (!token) {
        next(new Error("Authentication required"));
        return;
      }

      const session = await config.validateSession(token);
      if (!session || !session.isActive) {
        next(new Error("Invalid or expired session"));
        return;
      }

      if (session.expiresAt.getTime() <= Date.now()) {
        next(new Error("Session expired"));
        return;
      }

      if (session.role !== "ADMIN") {
        next(new Error("Forbidden"));
        return;
      }

      socket.data.userId = session.userId;
      socket.data.sessionToken = token;
      socket.data.sessionExpiresAt = session.expiresAt.getTime();
      socket.data.ipHash = getClientIpHash(socket.request);
      next();
    } catch {
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const ipHash = String(socket.data.ipHash ?? "unknown");
    activeByIp.set(ipHash, (activeByIp.get(ipHash) ?? 0) + 1);

    // Server-controlled room membership only — clients cannot choose or join arbitrary rooms.
    void socket.join(ADMIN_DASHBOARD_ROOM);

    socket.on("join", (_room: unknown, ack?: (res: { ok: boolean }) => void) => {
      if (typeof ack === "function") {
        ack({ ok: false });
      }
    });

    socket.on("subscribe", (_room: unknown, ack?: (res: { ok: boolean }) => void) => {
      if (typeof ack === "function") {
        ack({ ok: false });
      }
    });

    // Disconnect immediately when the session reaches expiration.
    const remainingMs = Math.max(
      0,
      Number(socket.data.sessionExpiresAt) - Date.now()
    );
    const expiryTimer = setTimeout(() => {
      socket.emit("session:expired");
      socket.disconnect(true);
    }, Math.min(remainingMs, MAX_TIMEOUT_MS));

    // Periodically re-check session revocation/role status in PostgreSQL.
    const revalidateTimer = setInterval(async () => {
      try {
        const token = String(socket.data.sessionToken ?? "");
        const current = await config.validateSession(token);
        if (
          !current ||
          !current.isActive ||
          current.role !== "ADMIN" ||
          current.expiresAt.getTime() <= Date.now()
        ) {
          socket.emit("session:expired");
          socket.disconnect(true);
        }
      } catch {
        // Keep connection on transient validation error until expiryTimer triggers.
      }
    }, revalidationMs);

    expiryTimer.unref?.();
    revalidateTimer.unref?.();

    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      clearInterval(revalidateTimer);
      const nextCount = (activeByIp.get(ipHash) ?? 1) - 1;
      if (nextCount <= 0) {
        activeByIp.delete(ipHash);
      } else {
        activeByIp.set(ipHash, nextCount);
      }
    });
  });

  return {
    httpServer,
    io,
    close: () =>
      new Promise<void>((resolve, reject) => {
        io.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          if (httpServer.listening) {
            httpServer.close((httpErr) => {
              if (httpErr) reject(httpErr);
              else resolve();
            });
          } else {
            resolve();
          }
        });
      }),
  };
}
