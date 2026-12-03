"use server";

import { after } from "next/server";

import { AddJobError, addJob } from "@/lib/add-job";
import { aiChoiceFrom } from "@/lib/ai-choice";
import {
  activeRunFor,
  enqueueAnalysis,
  processRunsInOrder,
} from "@/lib/analysis-queue";
import { db } from "@/lib/db";
import { MAX_BATCH } from "@/lib/rank-data";
import { getSession } from "@/lib/session";

export type RankStartResult =
  | {
      ok: true;
      jobIds: string[];
      queued: number;
      linkErrors: { url: string; error: string }[];
    }
  | { ok: false; error: string };

const LINK = /^https?:\/\/\S+$/i;

/**
 * Starts a batch ranking: adds any pasted links as jobs, queues an analysis
 * for each job that has none yet, and works through them one at a time in
 * the background. Jobs already analysed are ranked as they are, free.
 */
export async function startRanking(
  formData: FormData,
): Promise<RankStartResult> {
  const session = await getSession();
  if (!session)
    return { ok: false, error: "Your session ended. Sign in again." };
  const userId = session.user.id;

  const picked = formData.getAll("jobId").map(String).filter(Boolean);
  const links = [
    ...new Set(
      String(formData.get("links") ?? "")
        .split(/\s+/)
        .map((l) => l.trim())
        .filter((l) => LINK.test(l)),
    ),
  ];
  if (picked.length + links.length < 2) {
    return { ok: false, error: "Pick or paste at least 2 jobs to rank." };
  }
  if (picked.length + links.length > MAX_BATCH) {
    return { ok: false, error: `Rank up to ${MAX_BATCH} jobs at a time.` };
  }

  // The key (if any) lives only in this request and the closure below.
  const aiChoice = aiChoiceFrom(formData);

  // Pasted links become jobs first, one at a time to be gentle on the model.
  const linkErrors: { url: string; error: string }[] = [];
  const added: string[] = [];
  for (const url of links) {
    try {
      const { jobId } = await addJob({
        userId,
        url,
        text: "",
        aiChoice,
        source: "batch",
      });
      added.push(jobId);
    } catch (error) {
      linkErrors.push({
        url,
        error:
          error instanceof AddJobError
            ? error.message
            : "Couldn't read that link.",
      });
    }
  }

  const own = await db.job.findMany({
    where: { id: { in: picked }, userId },
    select: {
      id: true,
      analyses: { where: { status: "DONE" }, take: 1, select: { id: true } },
    },
  });
  const jobIds = [...new Set([...own.map((j) => j.id), ...added])];

  // Only jobs with no finished analysis need one.
  const runIds: string[] = [];
  for (const id of jobIds) {
    const analysed = own.find((j) => j.id === id)?.analyses.length;
    if (analysed) continue;
    const active = await activeRunFor(id);
    const run =
      active ?? (await enqueueAnalysis({ userId, jobId: id, aiChoice }));
    runIds.push(run.id);
  }
  if (runIds.length) after(() => processRunsInOrder(runIds, aiChoice));

  return { ok: true, jobIds, queued: runIds.length, linkErrors };
}
