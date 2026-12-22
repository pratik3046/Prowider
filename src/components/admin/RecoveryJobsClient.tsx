"use client";

import { useCallback, useState } from "react";

export interface RecoveryJobItem {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  status: "PENDING" | "PROCESSING" | "DELIVERED" | "FAILED";
  attempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface RecoveryJobsResponse {
  success: true;
  summary: Record<"PENDING" | "PROCESSING" | "DELIVERED" | "FAILED", number>;
  data: RecoveryJobItem[];
  currentPage: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

const STATUS_BADGE = {
  PENDING: "bg-warning-bg text-warning-fg border-warning-border",
  PROCESSING: "bg-info-bg text-info-fg border-info-border",
  DELIVERED: "bg-success-bg text-success-fg border-success-border",
  FAILED: "bg-danger-bg text-danger-fg border-danger-border",
} as const;

export function RecoveryJobsClient({
  initialData,
}: {
  initialData: RecoveryJobsResponse;
}) {
  const [data, setData] = useState<RecoveryJobsResponse>(initialData);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadJobs = useCallback(async (status: string, page = 1) => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20" });
    if (status) params.set("status", status);
    const res = await fetch(`/api/admin/recovery/jobs?${params.toString()}`, {
      cache: "no-store",
    });
    const json = await res.json();
    if (res.ok && json.success) {
      setData(json as RecoveryJobsResponse);
    }
  }, []);

  async function handleRetry(id: string) {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/recovery/jobs/${id}/retry`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMessage({ type: "err", text: json.message ?? "Retry failed." });
        return;
      }
      setMessage({ type: "ok", text: `Job ${id} queued for retry.` });
      await loadJobs(statusFilter, data.currentPage);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {(["PENDING", "PROCESSING", "DELIVERED", "FAILED"] as const).map(
          (st) => (
            <div
              key={st}
              className="flex flex-col gap-1 rounded-card border border-border bg-surface p-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {st}
              </p>
              <p className="text-2xl font-semibold tracking-tight text-text tabular-nums">
                {data.summary[st]}
              </p>
            </div>
          )
        )}
      </div>

      {message && (
        <div
          role={message.type === "err" ? "alert" : "status"}
          className={`rounded-card border px-4 py-3 text-sm ${
            message.type === "err"
              ? "border-danger-border bg-danger-bg text-danger-fg"
              : "border-success-border bg-success-bg text-success-fg"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            void loadJobs(e.target.value, 1);
          }}
          className="h-10 rounded-control border border-border bg-surface px-3 text-sm text-text transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="PROCESSING">Processing</option>
          <option value="DELIVERED">Delivered</option>
          <option value="FAILED">Failed</option>
        </select>

        <button
          type="button"
          onClick={() => void loadJobs(statusFilter, data.currentPage)}
          className="h-10 rounded-control border border-border bg-surface px-3 text-xs font-medium text-text transition-colors duration-150 hover:bg-surface-subtle"
        >
          Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-left text-sm">
            <thead className="bg-surface-subtle text-xs font-semibold uppercase tracking-wider text-text-muted">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Aggregate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Last Error</th>
                <th className="px-4 py-3">Next Attempt (UTC)</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.data.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-text-muted"
                  >
                    No outbox events found.
                  </td>
                </tr>
              ) : (
                data.data.map((job) => (
                  <tr
                    key={job.id}
                    className="align-top transition-colors duration-150 hover:bg-surface-subtle/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-medium text-text">
                        {job.eventType}
                      </p>
                      <p className="font-mono text-[11px] text-text-subtle">
                        {job.id.slice(0, 12)}&hellip;
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-muted">
                      <p>{job.aggregateType}</p>
                      <p className="font-mono text-[11px] text-text-subtle">
                        {job.aggregateId}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded-pill border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[job.status]}`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-muted tabular-nums">
                      {job.attempts}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-danger-fg">
                      {job.lastError ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-text-muted tabular-nums">
                      {job.status === "DELIVERED"
                        ? "—"
                        : job.nextAttemptAt.slice(0, 19).replace("T", " ")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {job.status === "FAILED" ? (
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void handleRetry(job.id)}
                          className="rounded-control border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text transition-colors duration-150 hover:bg-surface-subtle disabled:opacity-50"
                        >
                          {busyId === job.id ? "Queuing..." : "Retry"}
                        </button>
                      ) : (
                        <span className="text-xs text-text-subtle">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
