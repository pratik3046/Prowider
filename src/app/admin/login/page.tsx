import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { getCurrentSessionUser } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Sign In — Prowider",
};

export default async function AdminLoginPage() {
  const user = await getCurrentSessionUser();
  if (user && user.role === UserRole.ADMIN) {
    redirect("/admin");
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <header className="h-14 border-b border-border bg-surface">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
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
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12">
        <div className="flex flex-col gap-2 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-text-muted">
            Prowider Admin
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-text">
            Sign in to Dashboard
          </h1>
          <p className="text-sm text-text-muted">
            Administrator access is required to monitor providers, quotas, and
            leads.
          </p>
        </div>

        <AdminLoginForm />

        <p className="text-center text-xs text-text-muted">
          <Link href="/" className="hover:text-text hover:underline">
            &larr; Back to Prowider
          </Link>
        </p>
      </main>
    </div>
  );
}
