import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth";
import { AppError, toApiErrorResponse } from "@/lib/errors";
import { listRecoveryJobs } from "@/services/outbox.service";
import { formatZodIssues } from "@/validators/enquiry.schema";

export const dynamic = "force-dynamic";

const recoveryQuerySchema = z.object({
  status: z.enum(["PENDING", "PROCESSING", "DELIVERED", "FAILED"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export async function GET(request: Request) {
  const auth = await requireAdminApi(request);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const parsed = recoveryQuerySchema.safeParse({
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });

    if (!parsed.success) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Invalid query parameters.",
        errors: formatZodIssues(parsed.error),
      });
    }

    const result = await listRecoveryJobs(parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return toApiErrorResponse(error, { route: "GET /api/admin/recovery/jobs" });
  }
}
