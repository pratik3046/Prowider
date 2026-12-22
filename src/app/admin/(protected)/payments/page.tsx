import type { Metadata } from "next";
import { PaymentsClient } from "@/components/admin/PaymentsClient";
import { getLeadFilterOptions } from "@/services/admin.service";
import { getAdminPayments } from "@/services/payment.service";
import { adminPaymentsQuerySchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payments — Prowider Admin",
};

export default async function AdminPaymentsPage() {
  const initialQuery = adminPaymentsQuerySchema.parse({
    page: 1,
    pageSize: 10,
  });

  const [initialData, filterOptions] = await Promise.all([
    getAdminPayments(initialQuery),
    getLeadFilterOptions(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-text">
          Payments
        </h1>
        <p className="text-sm text-text-muted">
          Manage simulated provider subscriptions and inspect webhook-verified
          payment history.
        </p>
      </header>

      <PaymentsClient
        initialData={initialData}
        providers={filterOptions.providers}
      />
    </div>
  );
}
