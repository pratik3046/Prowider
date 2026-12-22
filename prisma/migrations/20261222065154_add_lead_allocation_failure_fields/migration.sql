-- CreateEnum
CREATE TYPE "AllocationFailureReason" AS ENUM ('MANDATORY_PROVIDER_INACTIVE', 'MANDATORY_PROVIDER_QUOTA_EXHAUSTED', 'INSUFFICIENT_OPTIONAL_PROVIDERS', 'PROVIDER_SERVICE_MISMATCH', 'ALLOCATION_CONCURRENCY_FAILURE', 'UNKNOWN_ALLOCATION_ERROR');

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "allocation_attempted_at" TIMESTAMP(3),
ADD COLUMN     "allocation_failure_reason" "AllocationFailureReason";

-- CreateIndex
CREATE INDEX "leads_status_allocation_failure_reason_idx" ON "leads"("status", "allocation_failure_reason");
