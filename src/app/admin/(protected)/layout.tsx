import { UserRole } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { getCurrentSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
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
            Your account does not have administrator permissions to view this
            dashboard.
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

  return <AdminShell user={user}>{children}</AdminShell>;
}
