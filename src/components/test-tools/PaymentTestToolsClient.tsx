"use client";

import { useCallback, useState, type FormEvent } from "react";
import {
  formatMinorAmount,
  SUBSCRIPTION_PLANS,
} from "@/lib/subscription-plans";
import type { PaginatedResponse } from "@/types/admin";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/enquiry";
import type {
  AdminPaymentListItem,
  SubscribeResponseData,
} from "@/types/payment";

interface ProviderOption {
  id: string;
  name: string;
  isActive: boolean;
}

interface PaymentTestToolsClientProps {
  providers: ProviderOption[];
  initialPayments: PaginatedResponse<AdminPaymentListItem>;
}

const PAYMENT_STATUS_STYLE = {
  INITIATED: "bg-amber-50 text-amber-800 ring-amber-200",
  SUCCESS: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  FAILED: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;

const SUB_STATUS_STYLE = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  FAILED: "bg-rose-50 text-rose-700 ring-rose-200",
  EXPIRED: "bg-slate-100 text-slate-600 ring-slate-200",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-200",
} as const;

export function PaymentTestToolsClient({
  providers,
  initialPayments,
}: PaymentTestToolsClientProps) {
  const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
  const [planCode, setPlanCode] = useState(SUBSCRIPTION_PLANS[0]?.code ?? "");
  const [payments, setPayments] =
    useState<AdminPaymentListItem[]>(initialPayments.data);
  const [isCreating, setIsCreating] = useState(false);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    title: string;
    detail?: string;
  } | null>(null);

  const refreshPayments = useCallback(async () => {
    const res = await fetch("/api/admin/payments?page=1&pageSize=20", {
      cache: "no-store",
    });
    const payload = (await res.json()) as
      | PaginatedResponse<AdminPaymentListItem>
      | ApiErrorResponse;
    if (res.ok && payload.success) {
      setPayments(payload.data);
    }
  }, []);

  async function handleSubscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreating(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, planCode }),
      });
      const payload = (await res.json()) as
        | ApiSuccessResponse<SubscribeResponseData>
        | ApiErrorResponse;

      if (!res.ok || !payload.success) {
        setFeedback({
          type: "error",
          title: payload.success ? "Subscription failed" : payload.message,
        });
        return;
      }

      setFeedback({
        type: "ok",
        title: `Initiated ${payload.data.payment.internalReference}`,
        detail: "Subscription is PENDING until a verified webhook is delivered.",
      });
      await refreshPayments();
    } catch {
      setFeedback({
        type: "error",
        title: "Network error while initiating subscription.",
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function runScenario(
    internalReference: string,
    scenario:
      | "success"
      | "failure"
      | "duplicate"
      | "invalid_signature"
      | "concurrent_duplicate"
  ) {
    setBusyRef(`${internalReference}:${scenario}`);
    setFeedback(null);

    try {
      const res = await fetch("/api/test-tools/simulate-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          internalReference,
          scenario,
          concurrency: scenario === "concurrent_duplicate" ? 5 : undefined,
        }),
      });
      const payload = await res.json();

      if (!res.ok || !payload.success) {
        setFeedback({
          type: "error",
          title: payload.message ?? "Simulation failed.",
        });
        return;
      }

      setFeedback({
        type: "ok",
        title: `Scenario "${scenario}" completed (${payload.eventId})`,
        detail: JSON.stringify(payload.results ?? payload.result),
      });
      await refreshPayments();
    } catch {
      setFeedback({
        type: "error",
        title: "Network error while running webhook simulation.",
      });
    } finally {
      setBusyRef(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Simulation banner */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
        <p className="font-semibold">
          Payment Simulation Environment — No real money is charged.
        </p>
        <p className="mt-1 text-xs text-amber-800">
          All actions dispatch signed (or intentionally invalid) HTTP webhooks
          through the real <code>POST /api/webhook/payment-success</code>{" "}
          endpoint. Webhook secrets remain strictly server-side.
        </p>
      </div>

      {/* Create pending subscription */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">
          1. Initiate Pending Subscription
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Plan pricing is resolved server-side from centralized configuration.
        </p>

        <form
          onSubmit={handleSubscribe}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <div>
            <label
              htmlFor="sim-provider"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Provider
            </label>
            <select
              id="sim-provider"
              value={providerId}
              onChange={(e) => setProviderId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.isActive ? "" : " (Inactive)"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sim-plan"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Plan (Server-Priced)
            </label>
            <select
              id="sim-plan"
              value={planCode}
              onChange={(e) => setPlanCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {SUBSCRIPTION_PLANS.map((plan) => (
                <option key={plan.code} value={plan.code}>
                  {plan.name} — {formatMinorAmount(plan.amount, plan.currency)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isCreating || !providerId}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:bg-slate-400"
            >
              {isCreating ? "Initiating..." : "Create Pending Subscription"}
            </button>
          </div>
        </form>
      </section>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-xl border px-5 py-4 text-sm ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <p className="font-medium">{feedback.title}</p>
          {feedback.detail && (
            <pre className="mt-2 overflow-x-auto rounded bg-white/70 p-2 font-mono text-xs text-slate-700">
              {feedback.detail}
            </pre>
          )}
        </div>
      )}

      {/* Payment & webhook simulator table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            2. Simulate Payment Webhooks ({payments.length})
          </h2>
          <button
            type="button"
            onClick={() => void refreshPayments()}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Payment Reference</th>
                <th className="px-4 py-3">Provider &amp; Plan</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Simulation Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No simulated payments yet. Initiate one above.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => {
                  const rowBusy = busyRef?.startsWith(payment.internalReference);
                  return (
                    <tr key={payment.id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs text-slate-800">
                          {payment.internalReference}
                        </p>
                        {payment.webhookEventId && (
                          <p className="mt-1 font-mono text-[11px] text-slate-500">
                            Last event: {payment.webhookEventId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {payment.provider.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {payment.subscription.planName}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-900">
                        {formatMinorAmount(payment.amount, payment.currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${PAYMENT_STATUS_STYLE[payment.status]}`}
                        >
                          {payment.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${SUB_STATUS_STYLE[payment.subscription.status]}`}
                        >
                          {payment.subscription.status}
                        </span>
                        {payment.subscription.expiryDate && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Exp:{" "}
                            {payment.subscription.expiryDate.slice(0, 10)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(rowBusy)}
                            onClick={() =>
                              void runScenario(
                                payment.internalReference,
                                "success"
                              )
                            }
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Success
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(rowBusy)}
                            onClick={() =>
                              void runScenario(
                                payment.internalReference,
                                "failure"
                              )
                            }
                            className="rounded border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                          >
                            Failure
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(rowBusy)}
                            onClick={() =>
                              void runScenario(
                                payment.internalReference,
                                "duplicate"
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(rowBusy)}
                            onClick={() =>
                              void runScenario(
                                payment.internalReference,
                                "invalid_signature"
                              )
                            }
                            className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Bad Sig
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(rowBusy)}
                            onClick={() =>
                              void runScenario(
                                payment.internalReference,
                                "concurrent_duplicate"
                              )
                            }
                            className="rounded border border-slate-300 bg-slate-100 px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-200 disabled:opacity-50"
                          >
                            5× Concurrent
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
