import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { readBoundedJsonObject } from "@/lib/http";
import { createPendingSubscriptionAndPayment } from "@/services/payment.service";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";
import type { SubscribeResponseData } from "@/types/payment";
import { formatZodIssues } from "@/validators/enquiry.schema";
import { subscribeSchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const bodyResult = await readBoundedJsonObject(request, 4096);
  if (!bodyResult.ok) {
    const payload: ApiErrorResponse = {
      success: false,
      message: bodyResult.message,
    };
    return NextResponse.json(payload, {
      status: bodyResult.status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const parsed = subscribeSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Invalid subscription request.",
      errors: formatZodIssues(parsed.error),
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const result = await createPendingSubscriptionAndPayment(parsed.data);

    if (!result.ok) {
      const payload: ApiErrorResponse = {
        success: false,
        message:
          result.code === "INVALID_PLAN"
            ? "Invalid subscription plan."
            : "Selected provider does not exist.",
      };
      return NextResponse.json(payload, {
        status: result.code === "INVALID_PLAN" ? 400 : 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload: ApiSuccessResponse<SubscribeResponseData> = {
      success: true,
      message:
        "Pending subscription and simulated payment initiated. Complete payment simulation via webhook.",
      data: result.data,
    };

    return NextResponse.json(payload, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "POST /api/subscribe failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to initiate subscription right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
