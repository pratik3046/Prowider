import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { AppError, toApiErrorResponse } from "@/lib/errors";
import { getRecoveryJobDetail } from "@/services/outbox.service";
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

  try {
    const { id } = await context.params;
    const parsedId = leadIdParamSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Invalid job identifier.",
      });
    }

    const job = await getRecoveryJobDetail(parsedId.data);
    if (!job) {
      throw new AppError({
        code: "RESOURCE_NOT_FOUND",
        message: "Recovery job not found.",
      });
    }

    return NextResponse.json(
      { success: true, data: job },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return toApiErrorResponse(error, {
      route: "GET /api/admin/recovery/jobs/[id]",
    });
  }
}
