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
      className="space-y-4 rounded-xl border border-rose-200 bg-white p-8 shadow-sm"
    >
      <h1 className="text-lg font-semibold text-slate-900">
        Unable to load dashboard data
      </h1>
      <p className="text-sm text-slate-600">
        An unexpected error occurred while fetching data from the server. Please
        try again.
      </p>
      <button
        type="button"
        onClick={reset}
        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        Retry
      </button>
    </div>
  );
}
