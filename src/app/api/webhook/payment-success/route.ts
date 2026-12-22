import { NextResponse } from "next/server";
import {
  getWebhookSecret,
  verifyWebhookSignature,
  WEBHOOK_SIGNATURE_HEADER,
} from "@/lib/webhook-signature";
import { processPaymentWebhook } from "@/services/payment.service";
import type { ApiErrorResponse } from "@/types/enquiry";
import { formatZodIssues } from "@/validators/enquiry.schema";
import { paymentWebhookSchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

const MAX_WEBHOOK_BYTES = 16 * 1024;

export async function POST(request: Request) {
  const secret = getWebhookSecret();
  if (!secret) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Payment webhook verification is not configured.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Content-Type must be application/json.",
    };
    return NextResponse.json(payload, {
      status: 415,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Read exact raw body BEFORE JSON parsing so HMAC verifies against untampered bytes.
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to read webhook body.",
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Webhook payload exceeds maximum allowed size.",
    };
    return NextResponse.json(payload, {
      status: 413,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const signatureHeader = request.headers.get(WEBHOOK_SIGNATURE_HEADER);
  if (!verifyWebhookSignature(rawBody, signatureHeader, secret)) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Invalid or missing webhook signature.",
    };
    return NextResponse.json(payload, {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Webhook body must be valid JSON.",
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const parsedEvent = paymentWebhookSchema.safeParse(parsedJson);
  if (!parsedEvent.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Invalid webhook event payload.",
      errors: formatZodIssues(parsedEvent.error),
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const result = await processPaymentWebhook({
      event: parsedEvent.data,
      rawBody,
    });

    return NextResponse.json(
      {
        success: result.status < 400,
        outcome: result.outcome,
        message: result.message,
      },
      {
        status: result.status,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "POST /api/webhook/payment-success failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to process payment webhook.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
