import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getAdminPaymentDetail } from "@/services/payment.service";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";
import type { AdminPaymentDetail } from "@/types/payment";
import { leadIdParamSchema } from "@/validators/admin.schema";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const parsedId = leadIdParamSchema.safeParse(id);
  if (!parsedId.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Invalid payment identifier.",
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const payment = await getAdminPaymentDetail(parsedId.data);
    if (!payment) {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Payment not found.",
      };
      return NextResponse.json(payload, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload: ApiSuccessResponse<AdminPaymentDetail> = {
      success: true,
      data: payment,
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/payments/[id] failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load payment details right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
