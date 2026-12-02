-- Timeline of every model and tool call in an analysis
ALTER TABLE "analysis" ADD COLUMN "trace" JSONB;
