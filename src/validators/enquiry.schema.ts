import { z } from "zod";
import type { FieldValidationError } from "@/types/enquiry";

export const ENQUIRY_LIMITS = {
  customerNameMin: 2,
  customerNameMax: 100,
  cityMin: 2,
  cityMax: 80,
  serviceIdMax: 64,
  descriptionMin: 10,
  descriptionMax: 1000,
} as const;

const SINGLE_LINE_CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const MULTILINE_CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const INDIAN_MOBILE_10_DIGITS = /^[6-9]\d{9}$/;

/**
 * Normalizes an Indian mobile number into canonical E.164 format (+91XXXXXXXXXX).
 * Accepts 10-digit numbers starting with 6-9, optionally prefixed with +91, 91, or 0,
 * and allows spaces, hyphens, or parentheses as separators.
 * Returns null if the input is not a valid Indian mobile number.
 */
export function normalizeIndianMobileNumber(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || SINGLE_LINE_CONTROL_CHARS.test(trimmed)) {
    return null;
  }

  const compact = trimmed.replace(/[\s()-]/g, "");

  if (compact.startsWith("+91")) {
    const digits = compact.slice(3);
    return INDIAN_MOBILE_10_DIGITS.test(digits) ? `+91${digits}` : null;
  }

  if (compact.startsWith("91") && compact.length === 12) {
    const digits = compact.slice(2);
    return INDIAN_MOBILE_10_DIGITS.test(digits) ? `+91${digits}` : null;
  }

  if (compact.startsWith("0") && compact.length === 11) {
    const digits = compact.slice(1);
    return INDIAN_MOBILE_10_DIGITS.test(digits) ? `+91${digits}` : null;
  }

  if (INDIAN_MOBILE_10_DIGITS.test(compact)) {
    return `+91${compact}`;
  }

  return null;
}

export const createEnquirySchema = z
  .object({
    customerName: z
      .string({ error: "Customer name is required." })
      .trim()
      .min(
        ENQUIRY_LIMITS.customerNameMin,
        `Customer name must be at least ${ENQUIRY_LIMITS.customerNameMin} characters.`
      )
      .max(
        ENQUIRY_LIMITS.customerNameMax,
        `Customer name must not exceed ${ENQUIRY_LIMITS.customerNameMax} characters.`
      )
      .refine((value) => !SINGLE_LINE_CONTROL_CHARS.test(value), {
        message: "Customer name contains invalid characters.",
      }),
    mobileNumber: z
      .string({ error: "Mobile number is required." })
      .trim()
      .min(1, "Mobile number is required.")
      .max(25, "Enter a valid Indian mobile number.")
      .transform((value, ctx) => {
        const normalized = normalizeIndianMobileNumber(value);
        if (!normalized) {
          ctx.addIssue({
            code: "custom",
            message:
              "Enter a valid 10-digit Indian mobile number (optionally prefixed with +91, 91, or 0).",
          });
          return z.NEVER;
        }
        return normalized;
      }),
    city: z
      .string({ error: "City is required." })
      .trim()
      .min(
        ENQUIRY_LIMITS.cityMin,
        `City must be at least ${ENQUIRY_LIMITS.cityMin} characters.`
      )
      .max(
        ENQUIRY_LIMITS.cityMax,
        `City must not exceed ${ENQUIRY_LIMITS.cityMax} characters.`
      )
      .refine((value) => !SINGLE_LINE_CONTROL_CHARS.test(value), {
        message: "City contains invalid characters.",
      }),
    serviceId: z
      .string({ error: "Please select a service." })
      .trim()
      .min(1, "Please select a service.")
      .max(ENQUIRY_LIMITS.serviceIdMax, "Invalid service identifier.")
      .refine((value) => !SINGLE_LINE_CONTROL_CHARS.test(value), {
        message: "Service identifier contains invalid characters.",
      }),
    description: z
      .string({ error: "Description of requirement is required." })
      .trim()
      .min(
        ENQUIRY_LIMITS.descriptionMin,
        `Description must be at least ${ENQUIRY_LIMITS.descriptionMin} characters.`
      )
      .max(
        ENQUIRY_LIMITS.descriptionMax,
        `Description must not exceed ${ENQUIRY_LIMITS.descriptionMax} characters.`
      )
      .refine((value) => !MULTILINE_CONTROL_CHARS.test(value), {
        message: "Description contains invalid control characters.",
      }),
  })
  .strict();

export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;

/**
 * Converts Zod validation issues into a stable field/message array without leaking internal schema details.
 */
export function formatZodIssues(error: z.ZodError): FieldValidationError[] {
  const formatted: FieldValidationError[] = [];

  for (const issue of error.issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) {
        formatted.push({
          field: key,
          message: `Unexpected field "${key}" is not allowed.`,
        });
      }
      continue;
    }

    const field = issue.path.length > 0 ? String(issue.path[0]) : "body";
    formatted.push({
      field,
      message: issue.message,
    });
  }

  return formatted;
}
