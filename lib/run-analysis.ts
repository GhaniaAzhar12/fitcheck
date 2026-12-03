import "server-only";

import { findEvidence } from "@/lib/agent/find-evidence";
import { octokitRepoApi, type RepoApi } from "@/lib/agent/repo-files";
import { fitScore } from "@/lib/agent/score";
import { createTracer, type TraceSpan } from "@/lib/agent/trace";
import type { AiChoice } from "@/lib/ai-choice";
import {
  aiErrorMessage,
  errorSummary,
  isTransientAiError,
} from "@/lib/ai-errors";
import { refundCredit, spendCredit } from "@/lib/credits";
import { cvSearcherFor } from "@/lib/cv-searcher";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { GitHubError, githubFor } from "@/lib/github";
import { JobExtraction } from "@/lib/job-extraction";
import { getModel } from "@/lib/model";
import { isOnboarded } from "@/lib/onboarding";
import {
  FREE_ANALYSES_PER_DAY,
  freeAnalysesToday,
  recordUsage,
  usesOwnResources,
} from "@/lib/usage";

/** A message that is safe to show the user as-is. */
export class AnalysisError extends Error {
  /** A temporary AI failure (rate limit, overload, timeout): worth retrying. */
  readonly retryable: boolean;
  constructor(message: string, options: { retryable?: boolean } = {}) {
    super(message);
    this.retryable = options.retryable ?? false;
  }
}

/** Used when there are no repos: the repo tools aren't offered, so never called. */
const NO_REPOS: RepoApi = {
  listTree: () => Promise.reject(new GitHubError("No GitHub repos chosen.")),
  readText: () => Promise.reject(new GitHubError("No GitHub repos chosen.")),
};

/**
 * Runs the evidence agent for one of the user's jobs and saves the run.
 * Failed runs are saved too (status FAILED with the reason), then re-thrown.
 */
export async function runAnalysis({
  userId,
  jobId,
  aiChoice,
  github: githubOverride,
  onProgress,
}: {
  userId: string;
  jobId: string;
  aiChoice?: AiChoice;
  /** Defaults to the user's GitHub login; scripts pass their own client. */
  github?: RepoApi;
  /** Called as each model or tool call ends, for live progress. */
  onProgress?: (span: TraceSpan, all: TraceSpan[]) => void;
}): Promise<{ analysisId: string; score: number | null }> {
  const job = await db.job.findFirst({
    where: { id: jobId, userId },
    select: { id: true, extracted: true },
  });
  if (!job) throw new AnalysisError("That job wasn't found.");

  const extracted = JobExtraction.safeParse(job.extracted);
  if (!extracted.success) {
    throw new AnalysisError(
      "This job's requirements couldn't be read. Add it again.",
    );
  }

  const profile = await db.profile.findUnique({
    where: { userId },
    select: { cvText: true, repos: true, cvOnly: true },
  });
  if (!isOnboarded(profile) || !profile?.cvText) {
    throw new AnalysisError("Finish Set up before analysing a job.");
  }

  // Protect the shared free tier: own keys and local models are unlimited.
  // Past the daily free allowance, each analysis takes 1 bought credit,
  // taken up front and given back if the run fails.
  let paidWithCredit = false;
  if (!usesOwnResources(aiChoice)) {
    const used = await freeAnalysesToday(userId);
    if (used >= FREE_ANALYSES_PER_DAY) {
      paidWithCredit = await spendCredit(userId, job.id);
      if (!paidWithCredit) {
        throw new AnalysisError(
          `You've used today's ${FREE_ANALYSES_PER_DAY} free analyses. Buy credits on the Credits page (test mode, no real money), add your own API key in Set up, or try again tomorrow.`,
        );
      }
    }
  }

  const { provider, modelId } = getModel(aiChoice);
  const started = Date.now();
  const tracer = createTracer(started, onProgress);
  const cvSearch = await tracer.time("Prepare CV search", () =>
    cvSearcherFor({
      userId,
      cvText: profile.cvText as string,
      jobId: job.id,
      aiChoice,
    }),
  );

  try {
    // CV-only: no repos, so no GitHub token is needed at all.
    const github =
      githubOverride ??
      (profile.repos.length
        ? octokitRepoApi(await githubFor(userId))
        : NO_REPOS);
    const result = await findEvidence({
      job: extracted.data,
      cvText: profile.cvText,
      searchCv: cvSearch.search,
      repos: profile.repos,
      github,
      modelOptions: aiChoice,
      tracer,
      onToolCall: (c) =>
        console.info(
          `[analysis ${job.id}] step ${c.step || "?"} ${c.ok ? "✓" : "✗"} ${c.tool} ${c.ms}ms · ${c.summary}`,
        ),
    });

    const score = fitScore(result.evidence);
    const analysis = await db.analysis.create({
      data: {
        jobId: job.id,
        status: "DONE",
        evidence: result.evidence,
        // Tool inputs come from the model as JSON, so this is safe to store.
        toolCalls: result.toolCalls as unknown as Prisma.InputJsonValue,
        trace: result.trace as unknown as Prisma.InputJsonValue,
        score,
        provider: result.provider,
        model: result.modelId,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        steps: result.steps,
        ms: result.ms,
      },
      select: { id: true },
    });
    await recordUsage({
      userId,
      jobId: job.id,
      kind: "ANALYSIS",
      provider: result.provider,
      model: result.modelId,
      aiChoice,
      credit: paidWithCredit,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      ms: result.ms,
    });
    return { analysisId: analysis.id, score };
  } catch (error) {
    const message =
      error instanceof GitHubError
        ? error.message
        : (aiErrorMessage(error) ?? "The analysis failed. Try again.");
    console.error(`[analysis ${job.id}]`, errorSummary(error));
    if (paidWithCredit) await refundCredit(userId, job.id);
    await db.analysis.create({
      data: {
        jobId: job.id,
        status: "FAILED",
        provider,
        model: modelId,
        ms: Date.now() - started,
        error: message,
      },
    });
    await recordUsage({
      userId,
      jobId: job.id,
      kind: "ANALYSIS",
      provider,
      model: modelId,
      aiChoice,
      // Refunded, so a failed run doesn't count against anything.
      credit: paidWithCredit,
      ok: false,
      ms: Date.now() - started,
    });
    throw new AnalysisError(message, {
      retryable: !(error instanceof GitHubError) && isTransientAiError(error),
    });
  } finally {
    await cvSearch.finish();
  }
}
