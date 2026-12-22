import { z } from "zod";

export const ADMIN_LEADS_MAX_PAGE_SIZE = 50;
export const ADMIN_LEADS_DEFAULT_PAGE_SIZE = 10;

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export const loginSchema = z
  .object({
    email: z
      .string({ error: "Email is required." })
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254, "Email address is too long."),
    password: z
      .string({ error: "Password is required." })
      .min(1, "Password is required.")
      .max(256, "Password is too long."),
  })
  .strict();

function isValidDateString(value: string): boolean {
  if (!DATE_ONLY_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const adminLeadsQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(100, "Search term must not exceed 100 characters.")
      .refine((v) => !CONTROL_CHARS.test(v), "Search contains invalid characters.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    serviceId: z
      .string()
      .trim()
      .max(64, "Invalid service filter.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid service filter.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    status: z
      .enum(["PENDING_ALLOCATION", "ALLOCATED", "ALLOCATION_FAILED"])
      .optional(),
    providerId: z
      .string()
      .trim()
      .max(64, "Invalid provider filter.")
      .refine((v) => !CONTROL_CHARS.test(v), "Invalid provider filter.")
      .optional()
      .transform((v) => (v && v.length > 0 ? v : undefined)),
    dateFrom: z
      .string()
      .trim()
      .refine(isValidDateString, "dateFrom must be a valid YYYY-MM-DD date.")
      .optional(),
    dateTo: z
      .string()
      .trim()
      .refine(isValidDateString, "dateTo must be a valid YYYY-MM-DD date.")
      .optional(),
    sort: z.enum(["newest", "oldest"]).default("newest"),
    page: z.coerce
      .number()
      .int("Page must be an integer.")
      .min(1, "Page must be at least 1.")
      .max(10_000, "Page is out of range.")
      .default(1),
    pageSize: z.coerce
      .number()
      .int("Page size must be an integer.")
      .min(1, "Page size must be at least 1.")
      .max(
        ADMIN_LEADS_MAX_PAGE_SIZE,
        `Page size must not exceed ${ADMIN_LEADS_MAX_PAGE_SIZE}.`
      )
      .default(ADMIN_LEADS_DEFAULT_PAGE_SIZE),
  })
  .refine(
    (data) => {
      if (data.dateFrom && data.dateTo) {
        return data.dateFrom <= data.dateTo;
      }
      return true;
    },
    {
      message: "dateFrom must not be after dateTo.",
      path: ["dateFrom"],
    }
  );

export type AdminLeadsQueryInput = z.infer<typeof adminLeadsQuerySchema>;

export const leadIdParamSchema = z
  .string()
  .trim()
  .min(1, "Invalid lead ID.")
  .max(64, "Invalid lead ID.")
  .refine((v) => !CONTROL_CHARS.test(v), "Invalid lead ID.");
