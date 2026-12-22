import "server-only";
import { createHash } from "node:crypto";

export const MAX_ENQUIRY_BODY_BYTES = 16 * 1024; // 16 KB

export type JsonBodyResult =
  | { ok: true; data: Record<string, unknown> }
  | {
      ok: false;
      status: 400 | 413 | 415;
      message: string;
    };

/**
 * Reads and parses a JSON request body safely with a strict byte limit.
 */
export async function readBoundedJsonObject(
  request: Request,
  maxBytes: number = MAX_ENQUIRY_BODY_BYTES
): Promise<JsonBodyResult> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      ok: false,
      status: 415,
      message: "Content-Type must be application/json.",
    };
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        message: "Request body exceeds the maximum allowed size.",
      };
    }
  }

  if (!request.body) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be valid JSON.",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return {
          ok: false,
          status: 413,
          message: "Request body exceeds the maximum allowed size.",
        };
      }

      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      message: "Unable to read request body.",
    };
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be valid JSON.",
    };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const rawText = new TextDecoder("utf-8", { fatal: false }).decode(merged);
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      status: 400,
      message: "Request body must be valid JSON.",
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be a JSON object.",
    };
  }

  return { ok: true, data: parsed as Record<string, unknown> };
}

/**
 * Returns a hashed client identifier derived from proxy IP headers so raw IPs are not stored or logged.
 */
export function getClientRateLimitKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const candidate =
    forwardedFor?.split(",")[0]?.trim() || realIp?.trim() || "unknown-client";

  return createHash("sha256").update(candidate).digest("hex").slice(0, 32);
}
