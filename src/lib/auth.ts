import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { UserRole } from "@prisma/client";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getPrismaClient } from "@/lib/prisma";
import type { AuthenticatedUser } from "@/types/admin";

export const SESSION_COOKIE_NAME = "prowider_admin_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

function isProductionCookie(): boolean {
  return process.env.NODE_ENV === "production";
}

export function getSessionCookieOptions(expiresAt: Date) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isProductionCookie(),
    expires: expiresAt,
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function getExpiredSessionCookieOptions() {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isProductionCookie(),
    expires: new Date(0),
    maxAge: 0,
  };
}

export function extractTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rawValueParts] = part.trim().split("=");
    if (rawName === SESSION_COOKIE_NAME) {
      const value = rawValueParts.join("=").trim();
      if (!value) {
        return null;
      }
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }

  return null;
}

/**
 * Creates a new opaque PostgreSQL-backed session storing only the SHA-256 hash of the token.
 */
export async function createAdminSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const prisma = getPrismaClient();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await prisma.adminSession.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });

  // Opportunistic expired-session cleanup for this user.
  await prisma.adminSession
    .deleteMany({
      where: {
        userId,
        expiresAt: { lte: new Date() },
      },
    })
    .catch(() => undefined);

  return { token, expiresAt };
}

/**
 * Deletes a session from PostgreSQL by raw cookie token.
 */
export async function deleteSessionByToken(token: string): Promise<void> {
  const prisma = getPrismaClient();
  const tokenHash = hashSessionToken(token);

  await prisma.adminSession.deleteMany({
    where: { tokenHash },
  });
}

/**
 * Resolves the authenticated user for a raw session token.
 * Rejects missing, expired, or deactivated accounts.
 */
export async function getUserFromSessionToken(
  token: string | null
): Promise<AuthenticatedUser | null> {
  if (!token || token.length < 20) {
    return null;
  }

  const prisma = getPrismaClient();
  const tokenHash = hashSessionToken(token);

  const session = await prisma.adminSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.adminSession
      .delete({ where: { id: session.id } })
      .catch(() => undefined);
    return null;
  }

  if (!session.user.isActive) {
    return null;
  }

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
  };
}

/**
 * Returns the currently authenticated user inside Server Components or Route Handlers.
 */
export async function getCurrentSessionUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  return getUserFromSessionToken(token);
}

export type AdminApiAuthResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

/**
 * Enforces both authentication (401) and ADMIN role authorization (403) on admin API routes.
 */
export async function requireAdminApi(
  request: Request
): Promise<AdminApiAuthResult> {
  const token = extractTokenFromRequest(request);
  const user = await getUserFromSessionToken(token);

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          message: "Authentication required.",
        },
        {
          status: 401,
          headers: { "Cache-Control": "no-store" },
        }
      ),
    };
  }

  if (user.role !== UserRole.ADMIN) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          message: "You are not authorized to access this resource.",
        },
        {
          status: 403,
          headers: { "Cache-Control": "no-store" },
        }
      ),
    };
  }

  return { ok: true, user };
}
