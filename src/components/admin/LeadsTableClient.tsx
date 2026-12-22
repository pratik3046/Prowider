"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime } from "@/components/admin/RealtimeProvider";
import { LeadStatusBadge } from "@/components/admin/StatusBadge";
import type {
  AdminLeadListItem,
  LeadFilterOptions,
  PaginatedResponse,
} from "@/types/admin";
import type { ApiErrorResponse } from "@/types/enquiry";

interface LeadsTableClientProps {
  initialData: PaginatedResponse<AdminLeadListItem>;
  filterOptions: LeadFilterOptions;
}

interface FilterState {
  search: string;
  serviceId: string;
  status: string;
  providerId: string;
  dateFrom: string;
  dateTo: string;
  sort: "newest" | "oldest";
  page: number;
  pageSize: number;
}

const DEFAULT_FILTERS: FilterState = {
  search: "",
  serviceId: "",
  status: "",
  providerId: "",
  dateFrom: "",
  dateTo: "",
  sort: "newest",
  page: 1,
  pageSize: 10,
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

export function LeadsTableClient({
  initialData,
  filterOptions,
}: LeadsTableClientProps) {
  const [filters, setFilters] = useState<FilterState>({
    ...DEFAULT_FILTERS,
    page: initialData.currentPage,
    pageSize: initialData.pageSize,
  });
  const [searchInput, setSearchInput] = useState("");
  const [result, setResult] =
    useState<PaginatedResponse<AdminLeadListItem>>(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFirstRender = useRef(true);
  const filtersRef = useRef(filters);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { subscribe } = useRealtime();

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const fetchLeads = useCallback(async (next: FilterState) => {
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.serviceId) params.set("serviceId", next.serviceId);
    if (next.status) params.set("status", next.status);
    if (next.providerId) params.set("providerId", next.providerId);
    if (next.dateFrom) params.set("dateFrom", next.dateFrom);
    if (next.dateTo) params.set("dateTo", next.dateTo);
    params.set("sort", next.sort);
    params.set("page", String(next.page));
    params.set("pageSize", String(next.pageSize));

    try {
      const response = await fetch(`/api/admin/leads?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as
        | PaginatedResponse<AdminLeadListItem>
        | ApiErrorResponse;

      if (!response.ok || !payload.success) {
        setError(
          payload.success ? "Unable to load leads." : payload.message
        );
        return;
      }

      setResult(payload);
    } catch {
      setError("A network error occurred while loading leads.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Debounce search text cleanly.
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
    void fetchLeads(filters);
  }, [filters, fetchLeads]);

  // Refetch current filtered view from PostgreSQL when realtime lead events arrive.
  useEffect(() => {
    const unsubscribe = subscribe(
      ["lead:created", "lead:allocated", "lead:pending", "dashboard:refresh"],
      () => {
        if (refreshTimerRef.current) {
          clearTimeout(refreshTimerRef.current);
        }
        refreshTimerRef.current = setTimeout(() => {
          refreshTimerRef.current = null;
          void fetchLeads(filtersRef.current);
        }, 300);
      }
    );

    return () => {
      unsubscribe();
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [subscribe, fetchLeads]);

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

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.serviceId ||
      filters.status ||
      filters.providerId ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.sort !== "newest"
  );

  return (
    <div className="space-y-5">
      {/* Filter bar */}
      <section
        aria-label="Lead search and filters"
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="lead-search"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Search (name or mobile)
            </label>
            <input
              id="lead-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="e.g. Aarav or 98765"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label
              htmlFor="lead-service"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Service
            </label>
            <select
              id="lead-service"
              value={filters.serviceId}
              onChange={(e) => updateFilter("serviceId", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="">All services</option>
              {filterOptions.services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lead-status"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Allocation Status
            </label>
            <select
              id="lead-status"
              value={filters.status}
              onChange={(e) => updateFilter("status", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="">All statuses</option>
              <option value="ALLOCATED">Allocated</option>
              <option value="PENDING_ALLOCATION">Pending Allocation</option>
              <option value="ALLOCATION_FAILED">Allocation Failed</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lead-provider"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Assigned Provider
            </label>
            <select
              id="lead-provider"
              value={filters.providerId}
              onChange={(e) => updateFilter("providerId", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="">All providers</option>
              {filterOptions.providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                  {provider.isActive ? "" : " (Inactive)"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="lead-date-from"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              From Date (UTC)
            </label>
            <input
              id="lead-date-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => updateFilter("dateFrom", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label
              htmlFor="lead-date-to"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              To Date (UTC)
            </label>
            <input
              id="lead-date-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => updateFilter("dateTo", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label
              htmlFor="lead-sort"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Sort by Submission
            </label>
            <select
              id="lead-sort"
              value={filters.sort}
              onChange={(e) =>
                updateFilter("sort", e.target.value as "newest" | "oldest")
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label
                htmlFor="lead-page-size"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Per page
              </label>
              <select
                id="lead-page-size"
                value={filters.pageSize}
                onChange={(e) =>
                  updateFilter("pageSize", Number(e.target.value))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Results table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Submitted (UTC)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Allocation Details</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-slate-100 ${
                isLoading ? "opacity-60" : ""
              }`}
            >
              {result.data.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    {isLoading
                      ? "Loading leads..."
                      : "No leads match the current filters."}
                  </td>
                </tr>
              ) : (
                result.data.map((lead) => (
                  <tr key={lead.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-slate-600">
                        {lead.id.slice(0, 10)}&hellip;
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {lead.customerName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {lead.mobileNumber} &middot; {lead.city}
                      </p>
                      <p className="mt-1 line-clamp-1 max-w-xs text-xs text-slate-500">
                        {lead.description}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {lead.service.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {formatDate(lead.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <LeadStatusBadge status={lead.status} />
                    </td>
                    <td className="px-4 py-3">
                      {lead.status === "ALLOCATED" &&
                      lead.assignedProviders.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {lead.assignedProviders.map((provider) => (
                            <span
                              key={provider.id}
                              className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                            >
                              {provider.name}
                            </span>
                          ))}
                        </div>
                      ) : lead.allocationFailureLabel ? (
                        <p className="max-w-xs text-xs text-amber-800">
                          {lead.allocationFailureLabel}
                        </p>
                      ) : (
                        <span className="text-xs text-slate-400">
                          No details recorded
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        href={`/admin/leads/${lead.id}`}
                        className="text-xs font-medium text-slate-900 underline-offset-2 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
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
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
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
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
