import type { DatabaseHealthStatus } from "@/types/database";

const STATUS_STYLES = {
  connected: {
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
    label: "Connected",
  },
  unconfigured: {
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
    label: "Configuration Required",
  },
  disconnected: {
    badge: "bg-rose-50 text-rose-700 ring-rose-200",
    dot: "bg-rose-500",
    label: "Disconnected",
  },
} as const;

interface DatabaseStatusCardProps {
  health: DatabaseHealthStatus;
}

export function DatabaseStatusCard({ health }: DatabaseStatusCardProps) {
  const styles = STATUS_STYLES[health.state];

  return (
    <section
      aria-label="Database connection status"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-700">
          PostgreSQL Database
        </span>
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${styles.badge}`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${styles.dot}`}
          />
          {styles.label}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">{health.message}</p>
    </section>
  );
}
