import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { getCurrentSessionUser } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Sign In | Prowider",
};

export default async function AdminLoginPage() {
  const user = await getCurrentSessionUser();
  if (user && user.role === UserRole.ADMIN) {
    redirect("/admin");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16">
      <div className="space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Prowider Admin
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Sign in to Dashboard
          </h1>
          <p className="text-sm text-slate-600">
            Administrator access is required to monitor providers, quotas, and
            leads.
          </p>
        </div>

        <AdminLoginForm />

        <p className="text-center text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-800 hover:underline">
            &larr; Back to Prowider
          </Link>
        </p>
      </div>
    </main>
  );
}
