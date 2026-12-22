"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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

interface PaymentsClientProps {
  initialData: PaginatedResponse<AdminPaymentListItem>;
  providers: ProviderOption[];
}

interface FilterState {
  search: string;
  providerId: string;
  status: string;
  dateFrom: string;
  dateTo: string;
  page: number;
  pageSize: number;
}

const DEFAULT_FILTERS: FilterState = {
  search: "",
  providerId: "",
  status: "",
  dateFrom: "",
  dateTo: "",
  page: 1,
  pageSize: 10,
};

const PAYMENT_STATUS_STYLE = {
  INITIATED: "bg-warning-bg text-warning-fg border-warning-border",
  SUCCESS: "bg-success-bg text-success-fg border-success-border",
  FAILED: "bg-danger-bg text-danger-fg border-danger-border",
} as const;

const SUB_STATUS_STYLE = {
  PENDING: "bg-warning-bg text-warning-fg border-warning-border",
  ACTIVE: "bg-success-bg text-success-fg border-success-border",
  FAILED: "bg-danger-bg text-danger-fg border-danger-border",
  EXPIRED: "bg-surface-subtle text-text-muted border-border",
  CANCELLED: "bg-surface-subtle text-text-muted border-border",
} as const;

const inputCls =
  "h-10 w-full rounded-control border border-border bg-surface px-3 text-sm text-text placeholder:text-text-subtle transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

export function PaymentsClient({
  initialData,
  providers,
}: PaymentsClientProps) {
  const [filters, setFilters] = useState<FilterState>({
    ...DEFAULT_FILTERS,
    page: initialData.currentPage,
    pageSize: initialData.pageSize,
  });
  const [searchInput, setSearchInput] = useState("");
  const [result, setResult] =
    useState<PaginatedResponse<AdminPaymentListItem>>(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFirstRender = useRef(true);

  const [newProviderId, setNewProviderId] = useState(providers[0]?.id ?? "");
  const [newPlanCode, setNewPlanCode] = useState(
    SUBSCRIPTION_PLANS[0]?.code ?? ""
  );
  const [isCreating, setIsCreating] = useState(false);
  const [createFeedback, setCreateFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const fetchPayments = useCallback(async (next: FilterState) => {
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.providerId) params.set("providerId", next.providerId);
    if (next.status) params.set("status", next.status);
    if (next.dateFrom) params.set("dateFrom", next.dateFrom);
    if (next.dateTo) params.set("dateTo", next.dateTo);
    params.set("page", String(next.page));
    params.set("pageSize", String(next.pageSize));

    try {
      const response = await fetch(`/api/admin/payments?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as
        | PaginatedResponse<AdminPaymentListItem>
        | ApiErrorResponse;

      if (!response.ok || !payload.success) {
        setError(
          payload.success ? "Unable to load payments." : payload.message
        );
        return;
      }

      setResult(payload);
    } catch {
      setError("A network error occurred while loading payments.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isFirstRender.current) {
      return;
    }
    const timer = setTimeout(() => {
      setFilters((prev) =>
        prev.search === searchInput.trim()
          ? prev
          : { ...prev, search: searchInput.trim(), page: 1 }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchPayments(filters);
  }, [filters, fetchPayments]);

  function updateFilter<K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      page: key === "page" ? (value as number) : 1,
    }));
  }

  function clearFilters() {
    setSearchInput("");
    setFilters(DEFAULT_FILTERS);
  }

  async function handleInitiateSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsCreating(true);
    setCreateFeedback(null);

    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: newProviderId,
          planCode: newPlanCode,
        }),
      });
      const payload = (await res.json()) as
        | ApiSuccessResponse<SubscribeResponseData>
        | ApiErrorResponse;

      if (!res.ok || !payload.success) {
        setCreateFeedback({
          type: "err",
          text: payload.success
            ? "Unable to initiate subscription."
            : payload.message,
        });
        return;
      }

      setCreateFeedback({
        type: "ok",
        text: `Initiated ${payload.data.payment.internalReference} (PENDING until a verified HMAC webhook is received at /api/webhook/payment-success).`,
      });
      await fetchPayments(filters);
    } catch {
      setCreateFeedback({
        type: "err",
        text: "A network error occurred while initiating the subscription.",
      });
    } finally {
      setIsCreating(false);
    }
  }

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.providerId ||
      filters.status ||
      filters.dateFrom ||
      filters.dateTo
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Initiate pending subscription */}
      <section
        aria-label="Initiate provider subscription"
        className="rounded-card border border-border bg-surface p-5"
      >
        <div className="mb-4">
          <h2 className="text-base font-semibold tracking-tight text-text">
            Initiate Subscription
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Creates a PENDING subscription and INITIATED payment using
            server-side plan pricing. Activation occurs only via a signed{" "}
            <code className="rounded bg-surface-subtle px-1 py-0.5 font-mono text-[11px]">
              POST /api/webhook/payment-success
            </code>{" "}
            webhook (no real money is charged).
          </p>
        </div>

        <form
          onSubmit={handleInitiateSubscription}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <select
            value={newProviderId}
            onChange={(e) => setNewProviderId(e.target.value)}
            aria-label="Select provider"
            className={inputCls}
          >
            {providers.map((provider) => (
              <option key={provider.id} value={provider.id}>
                {provider.name}
                {provider.isActive ? "" : " (Inactive)"}
              </option>
            ))}
          </select>

          <select
            value={newPlanCode}
            onChange={(e) => setNewPlanCode(e.target.value)}
            aria-label="Select subscription plan"
            className={inputCls}
          >
            {SUBSCRIPTION_PLANS.map((plan) => (
              <option key={plan.code} value={plan.code}>
                {plan.name} — {formatMinorAmount(plan.amount, plan.currency)}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={isCreating || !newProviderId}
            className="h-10 rounded-control bg-primary px-4 text-sm font-medium text-primary-fg transition-colors duration-150 hover:bg-primary-hover disabled:bg-border-strong disabled:text-text-subtle"
          >
            {isCreating ? "Initiating..." : "Create Pending Subscription"}
          </button>
        </form>

        {createFeedback && (
          <div
            role={createFeedback.type === "err" ? "alert" : "status"}
            className={`mt-4 rounded-control border px-4 py-3 text-xs ${
              createFeedback.type === "err"
                ? "border-danger-border bg-danger-bg text-danger-fg"
                : "border-success-border bg-success-bg text-success-fg"
            }`}
          >
            {createFeedback.text}
          </div>
        )}
      </section>

      {/* Filters */}
      <section
        aria-label="Payment filters"
        className="rounded-card border border-border bg-surface p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="payment-search"
              className="mb-1 block text-xs font-medium text-text-muted"
            >
              Reference
            </label>
            <input
              id="payment-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="pay_sim_..."
              className={inputCls}
            />
          </div>

          <div>
            <label
              htmlFor="payment-provider"
              className="mb-1 block text-xs font-medium text-text-muted"
            >
              Provider
            </label>
            <select
              id="payment-provider"
              value={filters.providerId}
              onChange={(e) => updateFilter("providerId", e.target.value)}
              className={inputCls}
            >
              <option value="">All providers</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="payment-status"
              className="mb-1 block text-xs font-medium text-text-muted"
            >
              Payment Status
            </label>
            <select
              id="payment-status"
              value={filters.status}
              onChange={(e) => updateFilter("status", e.target.value)}
              className={inputCls}
            >
              <option value="">All statuses</option>
              <option value="INITIATED">Initiated</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="payment-from"
              className="mb-1 block text-xs font-medium text-text-muted"
            >
              From Date (UTC)
            </label>
            <input
              id="payment-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => updateFilter("dateFrom", e.target.value)}
              className={inputCls}
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label
                htmlFor="payment-to"
                className="mb-1 block text-xs font-medium text-text-muted"
              >
                To Date (UTC)
              </label>
              <input
                id="payment-to"
                type="date"
                value={filters.dateTo}
                onChange={(e) => updateFilter("dateTo", e.target.value)}
                className={inputCls}
              />
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="h-10 rounded-control border border-border bg-surface px-3 text-xs font-medium text-text-muted transition-colors duration-150 hover:bg-surface-subtle hover:text-text"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-fg"
        >
          {error}
        </div>
      )}

      {/* Payment history table */}
      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Payment History
          </p>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void fetchPayments(filters)}
            className="rounded-control border border-border bg-surface px-3 py-1 text-xs font-medium text-text transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-50"
          >
            {isLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Created (UTC)</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-border ${isLoading ? "opacity-60" : ""}`}
            >
              {result.data.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-sm text-text-muted"
                  >
                    {isLoading ? "Loading payments..." : "No payments found."}
                  </td>
                </tr>
              ) : (
                result.data.map((payment) => (
                  <tr
                    key={payment.id}
                    className="align-top transition-colors duration-150 hover:bg-surface-subtle/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs text-text">
                        {payment.internalReference}
                      </p>
                      {payment.webhookEventId && (
                        <p className="mt-1 font-mono text-[11px] text-text-subtle">
                          Event: {payment.webhookEventId}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-text">
                        {payment.provider.name}
                      </p>
                      <p className="text-xs text-text-muted">
                        {payment.provider.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-text-muted">
                      <p className="text-text">
                        {payment.subscription.planName}
                      </p>
                      <p className="text-xs text-text-subtle">
                        {payment.subscription.billingInterval}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-text tabular-nums">
                      {formatMinorAmount(payment.amount, payment.currency)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-pill border px-2.5 py-0.5 text-xs font-medium ${PAYMENT_STATUS_STYLE[payment.status]}`}
                      >
                        {payment.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-pill border px-2.5 py-0.5 text-xs font-medium ${SUB_STATUS_STYLE[payment.subscription.status]}`}
                      >
                        {payment.subscription.status}
                      </span>
                      {payment.subscription.expiryDate && (
                        <p className="mt-1 text-[11px] text-text-muted tabular-nums">
                          Exp: {payment.subscription.expiryDate.slice(0, 10)}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-text-muted tabular-nums">
                      {formatDate(payment.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-subtle px-4 py-3 text-xs text-text-muted tabular-nums">
          <span>
            {result.totalRecords === 0
              ? "0 records"
              : `Page ${result.currentPage} of ${result.totalPages} (${result.totalRecords} total)`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading || result.currentPage <= 1}
              onClick={() => updateFilter("page", result.currentPage - 1)}
              className="rounded-control border border-border bg-surface px-3 py-1.5 font-medium text-text transition-colors duration-150 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={
                isLoading ||
                result.totalPages === 0 ||
                result.currentPage >= result.totalPages
              }
              onClick={() => updateFilter("page", result.currentPage + 1)}
              className="rounded-control border border-border bg-surface px-3 py-1.5 font-medium text-text transition-colors duration-150 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
