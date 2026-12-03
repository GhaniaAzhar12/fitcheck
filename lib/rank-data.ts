import "server-only";

import type { Evidence } from "@/lib/agent/evidence";
import type { RunProgress } from "@/lib/analysis-queue";
import { db } from "@/lib/db";
import { JobExtraction } from "@/lib/job-extraction";
import { type RankedJob, type RankInput, rankJobs } from "@/lib/rank";

export const MAX_BATCH = 10;

export type RankRow = RankedJob & {
  /** The queued or running analysis, for live progress. */
  run: {
    id: string;
    status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
    attempts: number;
    progress: RunProgress | null;
    runAfter: Date;
    lockedUntil: Date | null;
    provider: string;
    ownKey: boolean;
  } | null;
};

/**
 * Each job's latest finished analysis and latest run, ranked. Only the
 * person's own jobs; anything else is left out.
 */
export async function rankedJobsFor(
  userId: string,
  jobIds: string[],
): Promise<RankRow[]> {
  const ids = [...new Set(jobIds)].slice(0, MAX_BATCH);
  const jobs = await db.job.findMany({
    where: { id: { in: ids }, userId },
    select: {
      id: true,
      extracted: true,
      analyses: {
        where: { status: "DONE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { score: true, evidence: true },
      },
      runs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          attempts: true,
          progress: true,
          error: true,
          runAfter: true,
          lockedUntil: true,
          provider: true,
          ownKey: true,
        },
      },
    },
  });

  // Keep the order the person picked them in.
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const inputs: (RankInput & { run: RankRow["run"] })[] = [];
  for (const id of ids) {
    const job = byId.get(id);
    if (!job) continue;
    const extracted = JobExtraction.safeParse(job.extracted);
    const done = job.analyses[0];
    const run = job.runs[0] ?? null;
    const active = run && (run.status === "QUEUED" || run.status === "RUNNING");
    const state: RankInput["state"] = active
      ? "pending"
      : done
        ? "done"
        : run?.status === "FAILED"
          ? "failed"
          : "none";
    inputs.push({
      jobId: job.id,
      title: extracted.success ? extracted.data.title : "Untitled job",
      company: extracted.success ? extracted.data.company : null,
      state,
      score: done?.score ?? null,
      evidence: (done?.evidence ?? []) as Evidence[],
      error: run?.error ?? null,
      run: run
        ? {
            id: run.id,
            status: run.status,
            attempts: run.attempts,
            progress: run.progress as RunProgress | null,
            runAfter: run.runAfter,
            lockedUntil: run.lockedUntil,
            provider: run.provider,
            ownKey: run.ownKey,
          }
        : null,
    });
  }

  const runs = new Map(inputs.map((i) => [i.jobId, i.run]));
  return rankJobs(inputs).map((r) => ({
    ...r,
    run: runs.get(r.jobId) ?? null,
  }));
}
