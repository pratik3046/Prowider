import { NextResponse } from "next/server";
import {
  getClientRateLimitKey,
  readBoundedJsonObject,
} from "@/lib/http";
import { checkEnquiryRateLimit } from "@/lib/rate-limit";
import { createEnquiry } from "@/services/enquiry.service";
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  EnquirySubmissionData,
} from "@/types/enquiry";
import {
  createEnquirySchema,
  formatZodIssues,
} from "@/validators/enquiry.schema";

export const dynamic = "force-dynamic";

function buildRateLimitHeaders(rateLimit: {
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}): Record<string, string> {
  return {
    "Cache-Control": "no-store",
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "Retry-After": String(rateLimit.retryAfterSeconds),
  };
}

export async function POST(request: Request) {
  const clientKey = getClientRateLimitKey(request);
  const rateLimit = await checkEnquiryRateLimit(clientKey);
  const rateLimitHeaders = buildRateLimitHeaders(rateLimit);

  if (!rateLimit.allowed) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Too many enquiry submissions. Please try again shortly.",
    };
    return NextResponse.json(payload, {
      status: 429,
      headers: rateLimitHeaders,
    });
  }

  const bodyResult = await readBoundedJsonObject(request);
  if (!bodyResult.ok) {
    const payload: ApiErrorResponse = {
      success: false,
      message: bodyResult.message,
    };
    return NextResponse.json(payload, {
      status: bodyResult.status,
      headers: rateLimitHeaders,
    });
  }

  const parsed = createEnquirySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Please provide valid enquiry information.",
      errors: formatZodIssues(parsed.error),
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: rateLimitHeaders,
    });
  }

  try {
    const result = await createEnquiry(parsed.data);

    if (!result.ok) {
      if (result.code === "SERVICE_NOT_FOUND") {
        const payload: ApiErrorResponse = {
          success: false,
          message: "The selected service does not exist or is unavailable.",
        };
        return NextResponse.json(payload, {
          status: 404,
          headers: rateLimitHeaders,
        });
      }

      const payload: ApiErrorResponse = {
        success: false,
        message: "You have already submitted an enquiry for this service.",
      };
      return NextResponse.json(payload, {
        status: 409,
        headers: rateLimitHeaders,
      });
    }

    const payload: ApiSuccessResponse<EnquirySubmissionData> = {
      success: true,
      message: "Your enquiry has been submitted successfully.",
      data: result.data,
    };

    return NextResponse.json(payload, {
      status: 201,
      headers: rateLimitHeaders,
    });
  } catch (error) {
    console.error(
      "POST /api/enquiries failed:",
      error instanceof Error ? error.name : "UnknownError"
    );

    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to submit your enquiry right now. Please try again later.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: rateLimitHeaders,
    });
  }
}
