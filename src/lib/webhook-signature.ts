import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_SIGNATURE_HEADER = "x-prowider-signature";
const SIGNATURE_PREFIX = "sha256=";
const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

export function getWebhookSecret(): string | null {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (!secret || secret.length < 24) {
    return null;
  }
  return secret;
}

/**
 * Computes an HMAC-SHA256 signature header value for a raw webhook JSON payload.
 */
export function signWebhookPayload(rawBody: string, secret: string): string {
  const digest = createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  return `${SIGNATURE_PREFIX}${digest}`;
}

/**
 * Verifies the webhook signature header in constant time against the raw request body.
 * Rejects missing, malformed, wrong-length, or invalid signatures.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }

  const providedHex = trimmed.slice(SIGNATURE_PREFIX.length);
  if (!HEX_64_REGEX.test(providedHex)) {
    return false;
  }

  const expectedHex = createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}
