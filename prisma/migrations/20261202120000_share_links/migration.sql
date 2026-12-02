-- Public read-only links to a fit report, created and revoked by the owner
ALTER TABLE "analysis" ADD COLUMN "shareToken" TEXT,
ADD COLUMN "sharedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "analysis_shareToken_key" ON "analysis"("shareToken");
