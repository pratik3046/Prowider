import { NextResponse } from "next/server";
import {
  deleteSessionByToken,
  extractTokenFromRequest,
  getExpiredSessionCookieOptions,
  getUserFromSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { recordAuditLog } from "@/services/audit.service";
import type { ApiSuccessResponse } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    if (token) {
      const user = await getUserFromSessionToken(token);
      await deleteSessionByToken(token);
      if (user) {
        await recordAuditLog({
          actorId: user.id,
          action: "admin.logout",
          resourceType: "ADMIN_USER",
          resourceId: user.id,
        });
      }
    }
  } catch (error) {
    console.error(
      "POST /api/auth/logout session cleanup failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
  }

  const payload: ApiSuccessResponse<null> = {
    success: true,
    message: "Signed out successfully.",
    data: null,
  };

  const response = NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
  response.cookies.set(SESSION_COOKIE_NAME, "", getExpiredSessionCookieOptions());
  return response;
}
