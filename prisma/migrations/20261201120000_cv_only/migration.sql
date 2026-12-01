-- Lets people finish Set up with a CV alone, without GitHub repos
ALTER TABLE "profile" ADD COLUMN "cvOnly" BOOLEAN NOT NULL DEFAULT false;
