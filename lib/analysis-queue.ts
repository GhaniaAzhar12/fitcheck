import "server-only";

import type { TraceSpan } from "@/lib/agent/trace";
import type { AiChoice } from "@/lib/ai-choice";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getModel, type Provider } from "@/lib/model";
import { AnalysisError, runAnalysis } from "@/lib/run-analysis";

// A Postgres-backed queue for fit analyses. A run is a row: the page creates
// it and a worker claims it with one atomic UPDATE, so two servers never run
// the same analysis. The worker holds a lease (lockedUntil); if its server
// stops mid-run the lease runs out and the next status check starts it again.
// Temporary AI failures retry with a growing wait. An API key is never
// stored: it stays in memory, or comes back with the browser's next check.

export const MAX_ATTEMPTS = 3;
/** Waits before the 2nd and 3rd attempts. */
export const RETRY_WAITS_MS = [10_000, 30_000];
/** Longer than one analysis can run (the page allows 300 s). */
export const LEASE_MS = 330_000;
/** Don't start a retry in this invocation unless this much time is left. */
const MIN_RUN_MS = 150_000;
/** How long one server invocation may keep working (maxDuration 300 s). */
const BUDGET_MS = 280_000;

export type RunProgress = {
  stage:
    | "queued"
    | "preparing"
    | "researching"
    | "judging"
    | "retrying"
    | "done";
  step: number | null;
  toolCalls: number;
  /** The latest thing done, e.g. 'search_cv "TypeScript"'. */
  last: string | null;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What a page can show while the agent works, from its spans so far. */
export function progressFrom(spans: TraceSpan[]): RunProgress {
  const models = spans.filter((s) => s.kind === "model");
  const lastModel = models.at(-1);
  const tools = spans.filter((s) => s.kind === "tool");
  const lastTool = tools.at(-1);
  const judging =
    lastModel?.name === "Judge" ||
    (lastModel?.name.startsWith("Research") && lastModel.detail === "stop");
  return {
    stage:
      !models.length && !tools.length
        ? "preparing"
        : judging
          ? "judging"
          : "researching",
    step: models.filter((s) => s.name.startsWith("Research")).length || null,
    toolCalls: tools.length,
    last: lastTool
      ? `${lastTool.name}${lastTool.detail ? ` "${lastTool.detail}"` : ""}`
      : null,
  };
}

/** Rebuilds the model choice for a run. Own keys must be supplied again. */
export function choiceFor(
  run: { provider: string; ownKey: boolean },
  supplied: AiChoice,
): AiChoice | "needs-key" {
  if (run.ownKey) {
    return supplied?.apiKey && supplied.provider === run.provider
      ? supplied
      : "needs-key";
  }
  if (run.provider === "ollama") return { provider: "ollama" as Provider };
  return undefined;
}

/** The job's run that is still waiting or working, if any. */
export function activeRunFor(jobId: string) {
  return db.analysisRun.findFirst({
    where: { jobId, status: { in: ["QUEUED", "RUNNING"] } },
    orderBy: { createdAt: "desc" },
  });
}

/** Adds a run for a job, or returns the one already in progress. */
export async function enqueueAnalysis({
  userId,
  jobId,
  aiChoice,
}: {
  userId: string;
  jobId: string;
  aiChoice: AiChoice;
}) {
  const active = await activeRunFor(jobId);
  if (active) return active;
  const { provider, modelId } = getModel(aiChoice);
  return db.analysisRun.create({
    data: {
      userId,
      jobId,
      provider,
      modelId,
      ownKey: Boolean(aiChoice?.apiKey),
      progress: { stage: "queued", step: null, toolCalls: 0, last: null },
    },
  });
}

/**
 * Takes the run if nobody holds it: queued and due, or running with a lease
 * that ran out (its server stopped). One UPDATE, so only one worker wins.
 */
async function claim(runId: string): Promise<boolean> {
  const now = new Date();
  const { count } = await db.analysisRun.updateMany({
    where: {
      id: runId,
      OR: [
        { status: "QUEUED", runAfter: { lte: now } },
        { status: "RUNNING", lockedUntil: { lt: now } },
      ],
    },
    data: {
      status: "RUNNING",
      attempts: { increment: 1 },
      lockedUntil: new Date(now.getTime() + LEASE_MS),
    },
  });
  return count === 1;
}

/** True if a status check should start this run (again). */
export function needsWorker(run: {
  status: string;
  runAfter: Date;
  lockedUntil: Date | null;
}): boolean {
  const now = Date.now();
  if (run.status === "QUEUED") return run.runAfter.getTime() <= now;
  if (run.status === "RUNNING")
    return !run.lockedUntil || run.lockedUntil.getTime() < now;
  return false;
}

/**
 * Runs one queued analysis to the end: retries temporary AI failures, and
 * hands the run back to the queue if this invocation would run out of time.
 * Safe to call more than once: only the caller that claims the run works.
 */
export async function processRun(
  runId: string,
  aiChoice: AiChoice,
  /** Tests pass short waits; the app uses the defaults. */
  { waits = RETRY_WAITS_MS, budgetMs = BUDGET_MS, minRunMs = MIN_RUN_MS } = {},
): Promise<void> {
  const deadline = Date.now() + budgetMs;

  while (await claim(runId)) {
    const run = await db.analysisRun.findUniqueOrThrow({
      where: { id: runId },
    });

    let lastWrite = 0;
    const save = (progress: RunProgress) =>
      db.analysisRun.update({
        where: { id: runId },
        data: {
          progress: progress as unknown as Prisma.InputJsonValue,
          // Still working: keep the lease.
          lockedUntil: new Date(Date.now() + LEASE_MS),
        },
      });

    try {
      const result = await runAnalysis({
        userId: run.userId,
        jobId: run.jobId,
        aiChoice,
        onProgress: (_span, spans) => {
          // At most one write a second: the page polls about that often.
          if (Date.now() - lastWrite < 1000) return;
          lastWrite = Date.now();
          void save(progressFrom(spans)).catch(() => {});
        },
      });
      await db.analysisRun.update({
        where: { id: runId },
        data: {
          status: "DONE",
          analysisId: result.analysisId,
          error: null,
          lockedUntil: null,
          finishedAt: new Date(),
          progress: { stage: "done", step: null, toolCalls: 0, last: null },
        },
      });
      return;
    } catch (error) {
      const message =
        error instanceof AnalysisError
          ? error.message
          : "The analysis failed. Try again.";
      const retryable = error instanceof AnalysisError && error.retryable;

      if (!retryable || run.attempts >= MAX_ATTEMPTS) {
        await db.analysisRun.update({
          where: { id: runId },
          data: {
            status: "FAILED",
            error: message,
            lockedUntil: null,
            finishedAt: new Date(),
          },
        });
        return;
      }

      const wait = waits[run.attempts - 1] ?? waits.at(-1) ?? 30_000;
      await db.analysisRun.update({
        where: { id: runId },
        data: {
          status: "QUEUED",
          error: message,
          lockedUntil: null,
          runAfter: new Date(Date.now() + wait),
          progress: { stage: "retrying", step: null, toolCalls: 0, last: null },
        },
      });
      // Not enough time left here: the next status check starts the retry.
      if (Date.now() + wait + minRunMs > deadline) return;
      await sleep(wait);
    }
  }
}

/**
 * Works through several runs one after another (a batch ranking). One at a
 * time keeps a free-tier key under its per-minute limit; runs that don't
 * fit in this invocation stay queued for the next status check.
 */
export async function processRunsInOrder(
  runIds: string[],
  aiChoice: AiChoice,
  budgetMs = BUDGET_MS,
): Promise<void> {
  const deadline = Date.now() + budgetMs;
  for (const runId of runIds) {
    const left = deadline - Date.now();
    if (left < MIN_RUN_MS) return;
    await processRun(runId, aiChoice, { budgetMs: left });
  }
}
