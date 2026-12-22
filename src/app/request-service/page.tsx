import type { Metadata } from "next";
import Link from "next/link";
import { EnquiryForm } from "@/components/enquiry/EnquiryForm";
import { listActiveServices } from "@/services/enquiry.service";
import type { PublicService } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Request a Service — Prowider",
  description: "Submit a service enquiry without creating an account.",
};

export default async function RequestServicePage() {
  let services: PublicService[] = [];
  let loadError: string | null = null;

  try {
    services = await listActiveServices();
  } catch (error) {
    console.error(
      "Failed to load services for /request-service:",
      error instanceof Error ? error.name : "UnknownError"
    );
    loadError =
      "Unable to load available services right now. Please retry in a moment.";
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      {/* Public Minimal Header (56px) */}
      <header className="h-14 border-b border-border bg-surface">
        <div className="mx-auto flex h-full max-w-2xl items-center justify-between px-4">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-control px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-control bg-primary text-xs font-semibold text-primary-fg">
              P
            </span>
            <span className="text-base font-semibold tracking-tight text-text">
              Prowider
            </span>
          </Link>
          <Link
            href="/admin"
            className="inline-flex h-11 items-center justify-center rounded-control px-3 text-sm font-medium text-text-muted transition-colors duration-150 hover:text-text"
          >
            Admin
          </Link>
        </div>
      </header>

      {/* Main Form Container */}
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-5 sm:py-8">
        <div className="flex flex-col gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] w-fit items-center gap-1 text-sm font-medium text-text-muted transition-colors duration-150 hover:text-text"
          >
            &larr; Back to Prowider
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-text">
            Request a Service
          </h1>
          <p className="text-sm leading-5 text-text-muted">
            Tell us what you need and we will match your enquiry with active
            providers. No account is required.
          </p>
        </div>

        <EnquiryForm initialServices={services} initialLoadError={loadError} />
      </main>
    </div>
  );
}
