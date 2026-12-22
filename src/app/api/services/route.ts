import { NextResponse } from "next/server";
import { listActiveServices } from "@/services/enquiry.service";
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  PublicService,
} from "@/types/enquiry";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const services = await listActiveServices();
    const payload: ApiSuccessResponse<PublicService[]> = {
      success: true,
      data: services,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(
      "GET /api/services failed:",
      error instanceof Error ? error.name : "UnknownError"
    );

    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to load services right now.",
    };
    return NextResponse.json(payload, { status: 500 });
  }
}
