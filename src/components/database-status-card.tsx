import type { DatabaseHealthStatus } from "@/types/database";

const STATUS_DOT = {
  connected: "bg-success-fg",
  unconfigured: "bg-warning-fg",
  disconnected: "bg-danger-fg",
} as const;

const STATUS_LABEL = {
  connected: "Database Connected · Allocation Engine Ready",
  unconfigured: "Database Configuration Required",
  disconnected: "Database Disconnected · Retrying on Request",
} as const;

interface DatabaseStatusCardProps {
  health: DatabaseHealthStatus;
}

export function DatabaseStatusCard({ health }: DatabaseStatusCardProps) {
  return (
    <div
      role="status"
      aria-label="Database connection status"
      className="inline-flex items-center gap-2 rounded-pill border border-border bg-surface px-3 py-1.5"
    >
      <span
        aria-hidden="true"
        className={`inline-block h-2 w-2 rounded-pill ${STATUS_DOT[health.state]}`}
      />
      <span className="text-xs text-text-muted tabular-nums">
        {STATUS_LABEL[health.state]}
      </span>
    </div>
  );
}
