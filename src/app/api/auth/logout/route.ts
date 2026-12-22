import { NextResponse } from "next/server";
import {
  deleteSessionByToken,
  extractTokenFromRequest,
  getExpiredSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import type { ApiSuccessResponse } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    if (token) {
      await deleteSessionByToken(token);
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
