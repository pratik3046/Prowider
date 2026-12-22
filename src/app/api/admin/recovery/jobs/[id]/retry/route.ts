import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth";
import { AppError, toApiErrorResponse } from "@/lib/errors";
import { manualRetryOutboxJob } from "@/services/outbox.service";
import { leadIdParamSchema } from "@/validators/admin.schema";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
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

    const updated = await manualRetryOutboxJob({
      jobId: parsedId.data,
      actorId: auth.user.id,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Failed job queued for retry.",
        data: updated,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return toApiErrorResponse(error, {
      route: "POST /api/admin/recovery/jobs/[id]/retry",
    });
  }
}
