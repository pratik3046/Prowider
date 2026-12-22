import { NextResponse } from "next/server";
import {
  extractTokenFromRequest,
  getUserFromSessionToken,
} from "@/lib/auth";
import type { AuthenticatedUser } from "@/types/admin";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const token = extractTokenFromRequest(request);
    const user = await getUserFromSessionToken(token);

    if (!user) {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Authentication required.",
      };
      return NextResponse.json(payload, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload: ApiSuccessResponse<{ user: AuthenticatedUser }> = {
      success: true,
      data: { user },
    };
    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "GET /api/auth/me failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to verify session right now.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
