import type { BillingInterval } from "@prisma/client";

export interface SubscriptionPlan {
  code: string;
  name: string;
  description: string;
  amount: number; // Minor currency units (paise for INR)
  currency: "INR";
  billingInterval: BillingInterval;
  durationDays: number;
}

/**
 * Centralized subscription plan catalog.
 * Server-side pricing is authoritative; client requests only supply `planCode`.
 */
export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  {
    code: "starter_monthly",
    name: "Starter Monthly",
    description: "Simulated monthly plan for individual providers.",
    amount: 99_900,
    currency: "INR",
    billingInterval: "MONTHLY",
    durationDays: 30,
  },
  {
    code: "growth_monthly",
    name: "Growth Monthly",
    description: "Simulated monthly plan for growing providers.",
    amount: 249_900,
    currency: "INR",
    billingInterval: "MONTHLY",
    durationDays: 30,
  },
  {
    code: "pro_yearly",
    name: "Pro Yearly",
    description: "Simulated annual plan with 12-month coverage.",
    amount: 2_499_900,
    currency: "INR",
    billingInterval: "YEARLY",
    durationDays: 365,
  },
] as const;

const PLANS_BY_CODE = new Map<string, SubscriptionPlan>(
  SUBSCRIPTION_PLANS.map((plan) => [plan.code, plan])
);

export function getSubscriptionPlan(code: string): SubscriptionPlan | null {
  return PLANS_BY_CODE.get(code) ?? null;
}

export function formatMinorAmount(amount: number, currency: string): string {
  const major = amount / 100;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}
