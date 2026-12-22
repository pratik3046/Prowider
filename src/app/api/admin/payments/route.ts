import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getAdminPayments } from "@/services/payment.service";
import type { ApiErrorResponse } from "@/types/enquiry";
import { formatZodIssues } from "@/validators/enquiry.schema";
import { adminPaymentsQuerySchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const parsed = adminPaymentsQuerySchema.safeParse({
    search: url.searchParams.get("search") ?? undefined,
    providerId: url.searchParams.get("providerId") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    pageSize: url.searchParams.get("pageSize") ?? undefined,
  });

  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Invalid query parameters.",
      errors: formatZodIssues(parsed.error),
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const result = await getAdminPayments(parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/payments failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load payment history right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
