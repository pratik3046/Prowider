import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { getAdminLeadDetail } from "@/services/admin.service";
import type { AdminLeadDetail } from "@/types/admin";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";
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
      message: "Invalid lead identifier.",
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const lead = await getAdminLeadDetail(parsedId.data);
    if (!lead) {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Lead not found.",
      };
      return NextResponse.json(payload, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload: ApiSuccessResponse<AdminLeadDetail> = {
      success: true,
      data: lead,
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/admin/leads/[id] failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load lead details right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
