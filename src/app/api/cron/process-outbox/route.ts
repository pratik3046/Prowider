import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/errors";
import { logStructured } from "@/lib/logger";
import { processNextOutboxBatch } from "@/services/outbox.service";

export const dynamic = "force-dynamic";

function isAuthorizedCron(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || cronSecret.length < 16) {
    return false;
  }

  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(header, "utf8");
  const b = Buffer.from(expected, "utf8");

  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * Vercel Cron endpoint for processing pending transactional outbox events
 * without running a separate long-lived worker process.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json(
      { success: false, code: "AUTHENTICATION_ERROR", message: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const summary = await processNextOutboxBatch({
      workerId: "vercel_cron",
      batchSize: 25,
    });

    logStructured("info", "outbox.cron_completed", { ...summary });

    return NextResponse.json(
      { success: true, data: summary },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return toApiErrorResponse(error, { route: "GET /api/cron/process-outbox" });
  }
}
