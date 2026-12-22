import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getAdminLeads } from "@/services/admin.service";
import type { ApiErrorResponse } from "@/types/enquiry";
import { adminLeadsQuerySchema } from "@/validators/admin.schema";
import { formatZodIssues } from "@/validators/enquiry.schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const rawParams = {
    search: url.searchParams.get("search") ?? undefined,
    serviceId: url.searchParams.get("serviceId") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    providerId: url.searchParams.get("providerId") ?? undefined,
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
    sort: url.searchParams.get("sort") ?? undefined,
    page: url.searchParams.get("page") ?? undefined,
    pageSize: url.searchParams.get("pageSize") ?? undefined,
  };

  const parsed = adminLeadsQuerySchema.safeParse(rawParams);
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
    const result = await getAdminLeads(parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/leads failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load leads right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
