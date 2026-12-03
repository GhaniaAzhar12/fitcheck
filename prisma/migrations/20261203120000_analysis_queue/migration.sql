-- A Postgres-backed queue for fit analyses
CREATE TYPE "RunStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

CREATE TABLE "analysis_run" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" "RunStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "ownKey" BOOLEAN NOT NULL DEFAULT false,
    "progress" JSONB,
    "error" TEXT,
    "analysisId" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "analysis_run_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "analysis_run_jobId_createdAt_idx" ON "analysis_run"("jobId", "createdAt");
CREATE INDEX "analysis_run_status_runAfter_idx" ON "analysis_run"("status", "runAfter");

ALTER TABLE "analysis_run" ADD CONSTRAINT "analysis_run_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "analysis_run" ADD CONSTRAINT "analysis_run_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
