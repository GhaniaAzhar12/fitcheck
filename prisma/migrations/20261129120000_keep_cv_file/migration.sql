-- Keep the uploaded CV file and its look, so tailored downloads match it
ALTER TABLE "profile" ADD COLUMN "cvFile" BYTEA,
ADD COLUMN "cvFileType" TEXT,
ADD COLUMN "cvStyle" JSONB;
