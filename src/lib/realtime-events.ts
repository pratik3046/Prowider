import { z } from "zod";

export const ADMIN_DASHBOARD_ROOM = "admin:dashboard";
export const REALTIME_SESSION_COOKIE_NAME = "prowider_admin_session";

const idSchema = z.string().min(1).max(64);
const timestampSchema = z.string().datetime();
const failureReasonSchema = z.enum([
  "MANDATORY_PROVIDER_INACTIVE",
  "MANDATORY_PROVIDER_QUOTA_EXHAUSTED",
  "INSUFFICIENT_OPTIONAL_PROVIDERS",
  "PROVIDER_SERVICE_MISMATCH",
  "ALLOCATION_CONCURRENCY_FAILURE",
  "UNKNOWN_ALLOCATION_ERROR",
]);

export const leadCreatedEventSchema = z
  .object({
    type: z.literal("lead:created"),
    leadId: idSchema,
    serviceId: idSchema,
    timestamp: timestampSchema,
  })
  .strict();

export const leadAllocatedEventSchema = z
  .object({
    type: z.literal("lead:allocated"),
    leadId: idSchema,
    serviceId: idSchema,
    providerIds: z.array(idSchema).min(1).max(10),
    timestamp: timestampSchema,
  })
  .strict();

export const leadPendingEventSchema = z
  .object({
    type: z.literal("lead:pending"),
    leadId: idSchema,
    serviceId: idSchema,
    reason: failureReasonSchema,
    timestamp: timestampSchema,
  })
  .strict();

export const providerQuotaUpdatedEventSchema = z
  .object({
    type: z.literal("provider:quota_updated"),
    providerIds: z.array(idSchema).min(1).max(20),
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timestamp: timestampSchema,
  })
  .strict();

export const dashboardRefreshEventSchema = z
  .object({
    type: z.literal("dashboard:refresh"),
    scope: z.enum(["overview", "providers", "leads", "all"]),
    timestamp: timestampSchema,
  })
  .strict();

export const realtimeEventSchema = z.discriminatedUnion("type", [
  leadCreatedEventSchema,
  leadAllocatedEventSchema,
  leadPendingEventSchema,
  providerQuotaUpdatedEventSchema,
  dashboardRefreshEventSchema,
]);

export type RealtimeEvent = z.infer<typeof realtimeEventSchema>;
export type RealtimeEventName = RealtimeEvent["type"];

export const ALL_REALTIME_EVENTS: readonly RealtimeEventName[] = [
  "lead:created",
  "lead:allocated",
  "lead:pending",
  "provider:quota_updated",
  "dashboard:refresh",
];
