-- CreateEnum
CREATE TYPE "TestRunStatus" AS ENUM ('RUNNING', 'PASSED', 'FAILED', 'PARTIAL', 'CANCELLED');

-- CreateTable
CREATE TABLE "test_runs" (
    "id" TEXT NOT NULL,
    "test_type" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "status" "TestRunStatus" NOT NULL DEFAULT 'RUNNING',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "summary" JSONB,
    "error_details" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_runs_actor_id_created_at_idx" ON "test_runs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "test_runs_test_type_created_at_idx" ON "test_runs"("test_type", "created_at");

-- CreateIndex
CREATE INDEX "test_runs_status_created_at_idx" ON "test_runs"("status", "created_at");
