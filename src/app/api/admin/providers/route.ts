import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getProviderOverview } from "@/services/admin.service";
import type { ProviderOverviewItem } from "@/types/admin";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const providers = await getProviderOverview();
    const payload: ApiSuccessResponse<ProviderOverviewItem[]> = {
      success: true,
      data: providers,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/providers failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load provider details right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
