import "server-only";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash-redis" | "memory-fallback";
}

interface RateLimitOptions {
  namespace: string;
  identifier: string;
  maxRequests: number;
  windowMs: number;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const MAX_MEMORY_BUCKETS = 10_000;

const globalForRateLimit = globalThis as typeof globalThis & {
  __prowiderRateLimitBuckets?: Map<string, MemoryBucket>;
};

function getMemoryBuckets(): Map<string, MemoryBucket> {
  if (!globalForRateLimit.__prowiderRateLimitBuckets) {
    globalForRateLimit.__prowiderRateLimitBuckets = new Map();
  }
  return globalForRateLimit.__prowiderRateLimitBuckets;
}

function pruneExpiredBuckets(
  buckets: Map<string, MemoryBucket>,
  now: number
): void {
  if (buckets.size < MAX_MEMORY_BUCKETS) {
    return;
  }

  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }

  // If still saturated with active buckets, evict oldest entries to bound memory.
  if (buckets.size >= MAX_MEMORY_BUCKETS) {
    const excess = buckets.size - MAX_MEMORY_BUCKETS + 1;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) {
        break;
      }
    }
  }
}

function applyMemoryRateLimit(options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const buckets = getMemoryBuckets();
  pruneExpiredBuckets(buckets, now);

  const key = `${options.namespace}:${options.identifier}`;
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + options.windowMs;
    buckets.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      limit: options.maxRequests,
      remaining: Math.max(0, options.maxRequests - 1),
      retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      backend: "memory-fallback",
    };
  }

  if (existing.count >= options.maxRequests) {
    return {
      allowed: false,
      limit: options.maxRequests,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      backend: "memory-fallback",
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit: options.maxRequests,
    remaining: Math.max(0, options.maxRequests - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    backend: "memory-fallback",
  };
}

async function applyUpstashRateLimit(
  options: RateLimitOptions,
  restUrl: string,
  restToken: string
): Promise<RateLimitResult | null> {
  const windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
  const key = `ratelimit:${options.namespace}:${options.identifier}`;
  const endpoint = `${restUrl.replace(/\/+$/, "")}/pipeline`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(windowSeconds), "NX"],
        ["TTL", key],
      ]),
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    const results = (await response.json()) as Array<{ result?: unknown }>;
    const count = Number(results[0]?.result);
    const ttl = Number(results[2]?.result);

    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    const retryAfterSeconds =
      Number.isFinite(ttl) && ttl > 0 ? ttl : windowSeconds;
    const allowed = count <= options.maxRequests;

    return {
      allowed,
      limit: options.maxRequests,
      remaining: Math.max(0, options.maxRequests - count),
      retryAfterSeconds,
      backend: "upstash-redis",
    };
  } catch {
    return null;
  }
}

export const ENQUIRY_RATE_LIMIT = {
  namespace: "enquiry-submit",
  maxRequests: 10,
  windowMs: 60_000,
} as const;

export const AUTH_LOGIN_RATE_LIMIT = {
  namespace: "auth-login",
  maxRequests: 5,
  windowMs: 15 * 60_000,
} as const;

async function checkRateLimit(
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const restUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const restToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (restUrl && restToken) {
    const sharedResult = await applyUpstashRateLimit(
      options,
      restUrl,
      restToken
    );
    if (sharedResult) {
      return sharedResult;
    }
  }

  return applyMemoryRateLimit(options);
}

/**
 * Checks rate limit for public enquiry submissions.
 * Uses shared Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set.
 * Falls back to a bounded single-instance in-memory window only when no shared backend is configured.
 */
export async function checkEnquiryRateLimit(
  identifier: string
): Promise<RateLimitResult> {
  return checkRateLimit({
    namespace: ENQUIRY_RATE_LIMIT.namespace,
    identifier,
    maxRequests: ENQUIRY_RATE_LIMIT.maxRequests,
    windowMs: ENQUIRY_RATE_LIMIT.windowMs,
  });
}

/**
 * Checks brute-force rate limit for admin login attempts.
 */
export async function checkAuthRateLimit(
  identifier: string
): Promise<RateLimitResult> {
  return checkRateLimit({
    namespace: AUTH_LOGIN_RATE_LIMIT.namespace,
    identifier,
    maxRequests: AUTH_LOGIN_RATE_LIMIT.maxRequests,
    windowMs: AUTH_LOGIN_RATE_LIMIT.windowMs,
  });
}
