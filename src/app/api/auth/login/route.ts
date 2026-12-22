import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createAdminSession,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import {
  getClientRateLimitKey,
  readBoundedJsonObject,
} from "@/lib/http";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";
import { getPrismaClient } from "@/lib/prisma";
import { checkAuthRateLimit } from "@/lib/rate-limit";
import { recordAuditLog } from "@/services/audit.service";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";
import type { AuthenticatedUser } from "@/types/admin";
import { loginSchema } from "@/validators/admin.schema";
import { formatZodIssues } from "@/validators/enquiry.schema";

export const dynamic = "force-dynamic";

function buildNoStoreHeaders(rateLimit?: {
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}): Record<string, string> {
  if (!rateLimit) {
    return { "Cache-Control": "no-store" };
  }
  return {
    "Cache-Control": "no-store",
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "Retry-After": String(rateLimit.retryAfterSeconds),
  };
}

export async function POST(request: Request) {
  const clientKey = getClientRateLimitKey(request);
  const ipRateLimit = await checkAuthRateLimit(`ip:${clientKey}`);

  if (!ipRateLimit.allowed) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Too many login attempts. Please try again later.",
    };
    return NextResponse.json(payload, {
      status: 429,
      headers: buildNoStoreHeaders(ipRateLimit),
    });
  }

  const bodyResult = await readBoundedJsonObject(request, 4096);
  if (!bodyResult.ok) {
    const payload: ApiErrorResponse = {
      success: false,
      message: bodyResult.message,
    };
    return NextResponse.json(payload, {
      status: bodyResult.status,
      headers: buildNoStoreHeaders(ipRateLimit),
    });
  }

  const parsed = loginSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Please enter a valid email and password.",
      errors: formatZodIssues(parsed.error),
    };
    return NextResponse.json(payload, {
      status: 400,
      headers: buildNoStoreHeaders(ipRateLimit),
    });
  }

  // Secondary per-account+IP limit to reduce targeted credential stuffing without revealing existence.
  const emailHash = createHash("sha256")
    .update(`${parsed.data.email}:${clientKey}`)
    .digest("hex")
    .slice(0, 32);
  const accountRateLimit = await checkAuthRateLimit(`acct:${emailHash}`);
  if (!accountRateLimit.allowed) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Too many login attempts. Please try again later.",
    };
    return NextResponse.json(payload, {
      status: 429,
      headers: buildNoStoreHeaders(accountRateLimit),
    });
  }

  try {
    const prisma = getPrismaClient();
    const user = await prisma.adminUser.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        passwordHash: true,
      },
    });

    const passwordValid = user
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH);

    // Return the same generic error regardless of whether the account exists or is inactive.
    if (!user || !user.isActive || !passwordValid) {
      const payload: ApiErrorResponse = {
        success: false,
        message: "Invalid email or password.",
      };
      return NextResponse.json(payload, {
        status: 401,
        headers: buildNoStoreHeaders(ipRateLimit),
      });
    }

    const session = await createAdminSession(user.id);

    await recordAuditLog({
      actorId: user.id,
      action: "admin.login",
      resourceType: "ADMIN_USER",
      resourceId: user.id,
    });

    const safeUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const payload: ApiSuccessResponse<{ user: AuthenticatedUser }> = {
      success: true,
      message: "Signed in successfully.",
      data: { user: safeUser },
    };

    const response = NextResponse.json(payload, {
      status: 200,
      headers: buildNoStoreHeaders(),
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.token,
      getSessionCookieOptions(session.expiresAt)
    );
    return response;
  } catch (error) {
    console.error(
      "POST /api/auth/login failed:",
      error instanceof Error ? error.name : "UnknownError"
    );

    const payload: ApiErrorResponse = {
      success: false,
      message: "Unable to sign in right now. Please try again later.",
    };
    return NextResponse.json(payload, {
      status: 500,
      headers: buildNoStoreHeaders(),
    });
  }
}
