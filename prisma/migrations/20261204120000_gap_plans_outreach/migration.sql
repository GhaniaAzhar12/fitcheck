-- Gap plans and outreach drafts, saved on the analysis like tailoring
ALTER TYPE "UsageKind" ADD VALUE 'GAP_PLAN';
ALTER TYPE "UsageKind" ADD VALUE 'OUTREACH';

ALTER TABLE "analysis" ADD COLUMN "gapPlan" JSONB,
ADD COLUMN "outreach" JSONB;
