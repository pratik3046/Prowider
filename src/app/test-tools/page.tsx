import { UserRole } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { PaymentTestToolsClient } from "@/components/test-tools/PaymentTestToolsClient";
import { getCurrentSessionUser } from "@/lib/auth";
import { getLeadFilterOptions } from "@/services/admin.service";
import { getAdminPayments } from "@/services/payment.service";
import { adminPaymentsQuerySchema } from "@/validators/payment.schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payment Test Tools | Prowider Admin",
};

export default async function TestToolsPage() {
  const user = await getCurrentSessionUser();

  if (!user) {
    redirect("/admin/login");
  }

  if (user.role !== UserRole.ADMIN) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-16 text-center">
        <div className="space-y-4 rounded-xl border border-rose-200 bg-white p-8 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-rose-600">
            403 &middot; Forbidden
          </p>
          <h1 className="text-xl font-semibold text-slate-900">
            Access Denied
          </h1>
          <p className="text-sm text-slate-600">
            Only authorized administrators can access payment simulation tools.
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Return to Home
          </Link>
        </div>
      </main>
    );
  }

  const initialQuery = adminPaymentsQuerySchema.parse({
    page: 1,
    pageSize: 20,
  });

  const [filterOptions, initialPayments] = await Promise.all([
    getLeadFilterOptions(),
    getAdminPayments(initialQuery),
  ]);

  return (
    <AdminShell user={user}>
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Payment Simulation &amp; Webhook Test Tools
          </h1>
          <p className="text-sm text-slate-600">
            Authorized environment for verifying HMAC webhook signatures,
            idempotency, and subscription state transitions.
          </p>
        </div>

        <PaymentTestToolsClient
          providers={filterOptions.providers}
          initialPayments={initialPayments}
        />
      </div>
    </AdminShell>
  );
}
