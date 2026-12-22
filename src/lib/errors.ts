import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { logStructured } from "@/lib/logger";
import type { FieldValidationError } from "@/types/enquiry";

export type AppErrorCode =
  | "VALIDATION_ERROR"
  | "AUTHENTICATION_ERROR"
  | "AUTHORIZATION_ERROR"
  | "DUPLICATE_RESOURCE"
  | "RESOURCE_NOT_FOUND"
  | "QUOTA_EXHAUSTED"
  | "ALLOCATION_FAILURE"
  | "PAYMENT_FAILURE"
  | "EXTERNAL_SERVICE_FAILURE"
  | "DATABASE_FAILURE"
  | "INTERNAL_SERVER_ERROR";

const ERROR_STATUS_MAP: Readonly<Record<AppErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  AUTHENTICATION_ERROR: 401,
  AUTHORIZATION_ERROR: 403,
  DUPLICATE_RESOURCE: 409,
  RESOURCE_NOT_FOUND: 404,
  QUOTA_EXHAUSTED: 422,
  ALLOCATION_FAILURE: 422,
  PAYMENT_FAILURE: 400,
  EXTERNAL_SERVICE_FAILURE: 502,
  DATABASE_FAILURE: 503,
  INTERNAL_SERVER_ERROR: 500,
};

export interface AppErrorOptions {
  code: AppErrorCode;
  message: string;
  statusCode?: number;
  retryable?: boolean;
  errors?: FieldValidationError[];
  cause?: unknown;
}

/**
 * Typed application error with safe client-facing message and explicit HTTP status mapping.
 */
export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;
  public readonly errors?: FieldValidationError[];

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode ?? ERROR_STATUS_MAP[options.code];
    this.retryable = options.retryable ?? false;
    this.errors = options.errors;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/**
 * Maps any unknown error to a safe, consistent JSON API response without leaking
 * stack traces, SQL queries, schema names, or internal implementation details.
 */
export function toApiErrorResponse(
  error: unknown,
  context: { requestId?: string; route?: string } = {}
): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        code: error.code,
        message: error.message,
        ...(error.errors ? { errors: error.errors } : {}),
      },
      {
        status: error.statusCode,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const code: AppErrorCode =
      error.code === "P2002"
        ? "DUPLICATE_RESOURCE"
        : error.code === "P2025"
          ? "RESOURCE_NOT_FOUND"
          : "DATABASE_FAILURE";

    const status = ERROR_STATUS_MAP[code];
    const message =
      code === "DUPLICATE_RESOURCE"
        ? "A conflicting record already exists."
        : code === "RESOURCE_NOT_FOUND"
          ? "The requested resource was not found."
          : "A database error occurred. Please try again later.";

    logStructured("error", "api.prisma_error", {
      requestId: context.requestId,
      route: context.route,
      errorCode: error.code,
    });

    return NextResponse.json(
      { success: false, code, message },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }

  logStructured("error", "api.unexpected_error", {
    requestId: context.requestId,
    route: context.route,
    errorCode: error instanceof Error ? error.name : "UnknownError",
  });

  return NextResponse.json(
    {
      success: false,
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred. Please try again later.",
    },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}
