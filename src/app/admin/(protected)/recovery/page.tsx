import type { Metadata } from "next";
import { RecoveryJobsClient } from "@/components/admin/RecoveryJobsClient";
import { listRecoveryJobs } from "@/services/outbox.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Recovery — Prowider Admin",
};

export default async function AdminRecoveryPage() {
  const initialData = await listRecoveryJobs({ page: 1, pageSize: 20 });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-text">
          Recovery
        </h1>
        <p className="text-sm text-text-muted">
          Monitor transactional outbox events, delivery attempts, and retry
          exhausted failed jobs.
        </p>
      </header>

      <RecoveryJobsClient initialData={initialData} />
    </div>
  );
}
