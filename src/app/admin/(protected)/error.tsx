"use client";

export default function AdminError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-4 rounded-card border border-danger-border bg-surface p-6 sm:p-8"
    >
      <h1 className="text-lg font-semibold text-text">
        Unable to load dashboard data
      </h1>
      <p className="text-sm text-text-muted">
        An unexpected error occurred while fetching data from the server. Please
        try again.
      </p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex h-10 items-center justify-center rounded-control bg-primary px-4 text-sm font-medium text-primary-fg transition-colors duration-150 hover:bg-primary-hover"
      >
        Retry
      </button>
    </div>
  );
}
