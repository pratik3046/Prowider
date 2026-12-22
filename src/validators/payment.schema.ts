import { z } from "zod";
import { getSubscriptionPlan } from "@/lib/subscription-plans";

export const ADMIN_PAYMENTS_DEFAULT_PAGE_SIZE = 10;
export const ADMIN_PAYMENTS_MAX_PAGE_SIZE = 50;

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(value: string): boolean {
  if (!DATE_ONLY_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/**
 * Strict schema for initiating a simulated subscription.
 * Rejects client-supplied amounts, currencies, statuses, or extra fields.
 */
export const subscribeSchema = z
  .object({
    providerId: z
      .string({ error: "Provider is required." })
      .trim()
      .min(1, "Provider is required.")
      .max(64, "Invalid provider identifier.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid provider identifier."),
    planCode: z
      .string({ error: "Plan code is required." })
      .trim()
      .min(1, "Plan code is required.")
      .max(64, "Invalid plan code.")
      .refine((code) => getSubscriptionPlan(code) !== null, {
        message: "Invalid subscription plan.",
      }),
  })
  .strict();

export type SubscribeInput = z.infer<typeof subscribeSchema>;

export const paymentWebhookSchema = z
  .object({
    eventId: z
      .string({ error: "eventId is required." })
      .trim()
      .min(4, "eventId must be at least 4 characters.")
      .max(128, "eventId must not exceed 128 characters.")
      .refine((v) => !CONTROL_CHARS.test(v), "eventId contains invalid characters."),
    eventType: z.enum(["payment.succeeded", "payment.failed"]),
    internalReference: z
      .string({ error: "internalReference is required." })
      .trim()
      .min(8, "Invalid internalReference.")
      .max(128, "Invalid internalReference.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid internalReference."),
    externalReference: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid externalReference.")
      .optional(),
    amount: z
      .number({ error: "amount must be a positive integer." })
      .int("amount must be an integer in minor units.")
      .positive("amount must be positive."),
    currency: z
      .string({ error: "currency is required." })
      .trim()
      .length(3, "currency must be a 3-letter ISO code.")
      .transform((v) => v.toUpperCase()),
    status: z.enum(["SUCCESS", "FAILED"]),
  })
  .strict()
  .refine(
    (data) =>
      (data.eventType === "payment.succeeded" && data.status === "SUCCESS") ||
      (data.eventType === "payment.failed" && data.status === "FAILED"),
    {
      message: "eventType and status do not match.",
      path: ["status"],
    }
  );

export type PaymentWebhookInput = z.infer<typeof paymentWebhookSchema>;

export const adminPaymentsQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(128, "Search term is too long.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid search term.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    providerId: z
      .string()
      .trim()
      .max(64, "Invalid provider filter.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid provider filter.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    status: z.enum(["INITIATED", "SUCCESS", "FAILED"]).optional(),
    dateFrom: z
      .string()
      .trim()
      .refine(isValidDateString, "dateFrom must be YYYY-MM-DD.")
      .optional(),
    dateTo: z
      .string()
      .trim()
      .refine(isValidDateString, "dateTo must be YYYY-MM-DD.")
      .optional(),
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(ADMIN_PAYMENTS_MAX_PAGE_SIZE)
      .default(ADMIN_PAYMENTS_DEFAULT_PAGE_SIZE),
  })
  .refine(
    (data) => (!data.dateFrom || !data.dateTo ? true : data.dateFrom <= data.dateTo),
    { message: "dateFrom must not be after dateTo.", path: ["dateFrom"] }
  );

export type AdminPaymentsQueryInput = z.infer<typeof adminPaymentsQuerySchema>;

export const simulateWebhookSchema = z
  .object({
    internalReference: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .refine((v) => !CONTROL_CHARS.test(v)),
    scenario: z.enum([
      "success",
      "failure",
      "duplicate",
      "invalid_signature",
      "concurrent_duplicate",
    ]),
    eventId: z
      .string()
      .trim()
      .min(4)
      .max(128)
      .refine((v) => !CONTROL_CHARS.test(v))
      .optional(),
    concurrency: z.number().int().min(2).max(10).optional(),
  })
  .strict();
