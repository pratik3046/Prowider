import type { Metadata } from "next";
import Link from "next/link";
import { EnquiryForm } from "@/components/enquiry/EnquiryForm";
import { listActiveServices } from "@/services/enquiry.service";
import type { PublicService } from "@/types/enquiry";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Request a Service | Prowider",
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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-12 sm:py-16">
      <div className="space-y-6">
        <div className="space-y-2">
          <Link
            href="/"
            className="inline-flex items-center text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            &larr; Back to Prowider
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Request a Service
          </h1>
          <p className="text-sm leading-6 text-slate-600">
            Submit your enquiry below and we will record your request for
            service allocation. No account is required.
          </p>
        </div>

        <EnquiryForm initialServices={services} initialLoadError={loadError} />
      </div>
    </main>
  );
}
