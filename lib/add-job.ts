import "server-only";

import { NoObjectGeneratedError } from "ai";

import type { AiChoice } from "@/lib/ai-choice";
import { aiErrorMessage, errorSummary } from "@/lib/ai-errors";
import { db } from "@/lib/db";
import { extractJob, JobTextError } from "@/lib/extract-job";
import { fetchJobPage, JobPageError } from "@/lib/fetch-job-page";
import { normalizeJobUrl } from "@/lib/job-url";
import { getModel } from "@/lib/model";
import { track } from "@/lib/track";
import { recordUsage } from "@/lib/usage";

// Adding a job: read the link (or take the pasted text), pull out the
// requirements with the model, save it. Shared by the New job form and
// batch ranking, so both skip duplicates and log usage the same way.

/** A message that is safe to show the person. */
export class AddJobError extends Error {}

export async function addJob({
  userId,
  url,
  text,
  aiChoice,
  source,
}: {
  userId: string;
  url: string;
  text: string;
  aiChoice: AiChoice;
  source: "paste" | "link" | "bookmarklet" | "extension" | "batch";
}): Promise<{ jobId: string; existing: boolean }> {
  // Already saved? Use it instead of making a duplicate (and spending tokens).
  const existingId = await findExistingJob(userId, url, text);
  if (existingId) return { jobId: existingId, existing: true };

  const started = Date.now();
  try {
    // Pasted text wins: it's what the person actually sees.
    const rawText = text || (await fetchJobPage(url));
    const result = await extractJob(rawText, aiChoice);
    const job = await db.job.create({
      data: { userId, url: url || null, rawText, extracted: result.data },
      select: { id: true },
    });
    await track({ name: "job_added", userId, props: { source } });
    await recordUsage({
      userId,
      jobId: job.id,
      kind: "EXTRACT",
      provider: result.provider,
      model: result.modelId,
      aiChoice,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      ms: result.ms,
    });
    return { jobId: job.id, existing: false };
  } catch (error) {
    console.error("[addJob]", errorSummary(error));
    // Page and text problems never reached the model; model failures did.
    if (!(error instanceof JobPageError || error instanceof JobTextError)) {
      const { provider, modelId } = getModel(aiChoice);
      await recordUsage({
        userId,
        kind: "EXTRACT",
        provider,
        model: modelId,
        aiChoice,
        ok: false,
        ms: Date.now() - started,
      });
    }
    throw new AddJobError(friendlyError(error));
  }
}

/**
 * The user's saved job with the same link (ignoring tracking bits), or the
 * same text. The link is checked first: text sent by the bookmarklet can
 * differ a little each time (ads, "posted 3 days ago").
 */
export async function findExistingJob(
  userId: string,
  url: string,
  text: string,
): Promise<string | null> {
  const wanted = url ? normalizeJobUrl(url) : null;
  if (wanted) {
    const saved = await db.job.findMany({
      where: { userId, url: { not: null } },
      select: { id: true, url: true },
      orderBy: { createdAt: "desc" },
    });
    const match = saved.find((j) => j.url && normalizeJobUrl(j.url) === wanted);
    if (match) return match.id;
  }
  if (text) {
    const same = await db.job.findFirst({
      where: { userId, rawText: text },
      select: { id: true },
    });
    if (same) return same.id;
  }
  return null;
}

function friendlyError(error: unknown): string {
  if (error instanceof JobPageError || error instanceof JobTextError) {
    return error.message;
  }
  if (NoObjectGeneratedError.isInstance(error)) {
    return "The AI couldn't make sense of that text. Check it's a full job post and try again.";
  }
  return (
    aiErrorMessage(error) ??
    "Something went wrong reading that job. Try again, or paste the text instead."
  );
}
