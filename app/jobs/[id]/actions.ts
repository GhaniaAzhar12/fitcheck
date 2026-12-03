"use server";

import { after } from "next/server";

import { aiChoiceFrom } from "@/lib/ai-choice";
import { enqueueAnalysis, processRun } from "@/lib/analysis-queue";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";

export type StartResult = { runId: string } | { error: string };

/**
 * Queues an analysis and returns at once; the work carries on after the
 * response (after()), so closing the tab doesn't stop it. The page then
 * polls /api/analysis-runs/<id> for progress.
 */
export async function startAnalysis(formData: FormData): Promise<StartResult> {
  const session = await getSession();
  if (!session) return { error: "Your session ended. Sign in again." };

  const jobId = String(formData.get("jobId") ?? "");
  const job = await db.job.findFirst({
    where: { id: jobId, userId: session.user.id },
    select: { id: true },
  });
  if (!job) return { error: "That job wasn't found." };

  // The key (if any) lives only in this closure, never in the database.
  const aiChoice = aiChoiceFrom(formData);
  const run = await enqueueAnalysis({
    userId: session.user.id,
    jobId: job.id,
    aiChoice,
  });
  after(() => processRun(run.id, aiChoice));
  return { runId: run.id };
}
