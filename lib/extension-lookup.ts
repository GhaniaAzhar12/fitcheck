import type { Evidence } from "@/lib/agent/evidence";
import { JobExtraction } from "@/lib/job-extraction";
import { jobUrlFingerprint } from "@/lib/job-url";
import { fitCall } from "@/lib/rank";
import type { Verdict } from "@/lib/report-blocks";

// "Have I saved this job?" for the browser extension. It sends a
// fingerprint of the page's link, never the link itself, and gets back the
// saved job's latest verdict.

export const FINGERPRINT = /^[a-f0-9]{64}$/;

export type SavedJobForLookup = {
  id: string;
  url: string | null;
  extracted: unknown;
  analyses: { score: number | null; evidence: unknown }[];
};

export type LookupJob = {
  id: string;
  title: string;
  company: string | null;
  /** null until an analysis has finished. */
  score: number | null;
  verdict: Verdict | null;
};

export type LookupResult =
  | { signedIn: false; job: null }
  | { signedIn: true; job: LookupJob | null };

/** The newest saved job whose link has this fingerprint, if any. */
export async function findByFingerprint<T extends { url: string | null }>(
  jobs: T[],
  fingerprint: string,
): Promise<T | null> {
  for (const job of jobs) {
    if (job.url && (await jobUrlFingerprint(job.url)) === fingerprint)
      return job;
  }
  return null;
}

/** Only what the popup shows: no evidence, CV or job text. */
export function toLookupJob(job: SavedJobForLookup): LookupJob {
  const parsed = JobExtraction.safeParse(job.extracted);
  const latest = job.analyses[0];
  const evidence = (latest?.evidence ?? []) as Evidence[];
  return {
    id: job.id,
    title: parsed.success ? parsed.data.title : "Saved job",
    company: parsed.success ? parsed.data.company : null,
    score: latest?.score ?? null,
    verdict: latest ? fitCall(latest.score, evidence).verdict : null,
  };
}

/**
 * Only extension pages (and non-browser clients) may ask. A web page
 * can't send the signed-in cookie cross-site anyway; this says no first.
 */
export function allowedOrigin(origin: string | null): boolean {
  return !origin || /^(chrome|moz)-extension:\/\/[\w-]+$/.test(origin);
}
