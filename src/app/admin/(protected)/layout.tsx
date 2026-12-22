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
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center bg-bg px-6 py-16 text-center">
        <div className="flex flex-col items-center gap-4 rounded-card border border-danger-border bg-surface p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-danger-fg">
            403 &middot; Forbidden
          </p>
          <h1 className="text-xl font-semibold text-text">Access Denied</h1>
          <p className="text-sm text-text-muted">
            Your account does not have administrator permissions to view this
            dashboard.
          </p>
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-control bg-primary px-4 text-sm font-medium text-primary-fg transition-colors duration-150 hover:bg-primary-hover"
          >
            Return to Home
          </Link>
        </div>
      </main>
    );
  }

  return <AdminShell user={user}>{children}</AdminShell>;
}
