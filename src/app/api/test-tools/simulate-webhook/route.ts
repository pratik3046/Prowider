import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { readBoundedJsonObject } from "@/lib/http";
import { getPrismaClient } from "@/lib/prisma";
import {
  getWebhookSecret,
  signWebhookPayload,
  WEBHOOK_SIGNATURE_HEADER,
} from "@/lib/webhook-signature";
import type { ApiErrorResponse } from "@/types/enquiry";
import { formatZodIssues } from "@/validators/enquiry.schema";
import { simulateWebhookSchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

async function dispatchSignedWebhook(
  webhookUrl: string,
  rawBody: string,
  signature: string
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [WEBHOOK_SIGNATURE_HEADER]: signature,
    },
    body: rawBody,
    cache: "no-store",
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

/**
 * Admin-only simulator that constructs a webhook payload on the server, signs it
 * (or intentionally corrupts the signature), and sends it through the real
 * POST /api/webhook/payment-success endpoint. Never bypasses verification.
 */
export async function POST(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const secret = getWebhookSecret();
  if (!secret) {
    const payload: ApiErrorResponse = {
      success: false,
      message:
        "PAYMENT_WEBHOOK_SECRET is not configured (must be at least 24 characters).",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const bodyResult = await readBoundedJsonObject(request, 4096);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { success: false, message: bodyResult.message },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = simulateWebhookSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid simulation request.",
        errors: formatZodIssues(parsed.error),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const prisma = getPrismaClient();
  const payment = await prisma.payment.findUnique({
    where: { internalReference: parsed.data.internalReference },
    select: {
      internalReference: true,
      amount: true,
      currency: true,
      webhookEventId: true,
    },
  });

  if (!payment) {
    return NextResponse.json(
      { success: false, message: "Payment reference not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const eventId =
    parsed.data.eventId ??
    (parsed.data.scenario === "duplicate" && payment.webhookEventId
      ? payment.webhookEventId
      : `evt_sim_${randomBytes(10).toString("hex")}`);

  const isFailure = parsed.data.scenario === "failure";
  const eventPayload = {
    eventId,
    eventType: isFailure ? "payment.failed" : "payment.succeeded",
    internalReference: payment.internalReference,
    externalReference: `ext_sim_${randomBytes(8).toString("hex")}`,
    amount: payment.amount,
    currency: payment.currency,
    status: isFailure ? "FAILED" : "SUCCESS",
  };

  const rawBody = JSON.stringify(eventPayload);
  const signature =
    parsed.data.scenario === "invalid_signature"
      ? `sha256=${"0".repeat(64)}`
      : signWebhookPayload(rawBody, secret);

  const origin = new URL(request.url).origin;
  const webhookUrl = `${origin}/api/webhook/payment-success`;

  try {
    if (parsed.data.scenario === "concurrent_duplicate") {
      const count = parsed.data.concurrency ?? 5;
      const results = await Promise.all(
        Array.from({ length: count }, () =>
          dispatchSignedWebhook(webhookUrl, rawBody, signature)
        )
      );
      return NextResponse.json(
        {
          success: true,
          scenario: parsed.data.scenario,
          eventId,
          simulationMode: true,
          results,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await dispatchSignedWebhook(webhookUrl, rawBody, signature);
    return NextResponse.json(
      {
        success: true,
        scenario: parsed.data.scenario,
        eventId,
        simulationMode: true,
        result,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error(
      "POST /api/test-tools/simulate-webhook failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    return NextResponse.json(
      { success: false, message: "Failed to dispatch simulated webhook." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
