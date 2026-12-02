import { randomBytes } from "node:crypto";

import type { Evidence } from "@/lib/agent/evidence";
import { JobExtraction } from "@/lib/job-extraction";
import { type Verdict, verdictFrom } from "@/lib/report-blocks";

// Public, read-only links to one fit report. The owner creates and revokes
// them. A shared page shows the job, the score, the report and the
// evidence; never the person's name, email or CV text.

/** 144 random bits, URL-safe: links can't be guessed or listed. */
export function newShareToken(): string {
  return randomBytes(18).toString("base64url");
}

/** Tokens are 24 URL-safe characters; anything else is never looked up. */
export function isShareToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{24}$/.test(value);
}

/**
 * The report without its "Pitch" section: that line is written in the
 * person's voice for their own cover note, not for a public page.
 */
export function publicReportText(report: string | null): string | null {
  if (!report) return null;
  const cut = report.search(/^#{1,4}\s*pitch\b/im);
  return (cut === -1 ? report : report.slice(0, cut)).trim() || null;
}

export function verdictOf(report: string | null): Verdict | null {
  const m = report?.match(/^#{1,4}\s*verdict\s*:\s*(.+)$/im);
  return m ? verdictFrom(m[1].replace(/\*\*/g, "")) : null;
}

export type SharedReport = {
  job: Pick<
    JobExtraction,
    "title" | "company" | "seniority" | "remote" | "location"
  >;
  score: number | null;
  verdict: Verdict | null;
  report: string | null;
  evidence: Evidence[];
  counts: { met: number; partial: number; gap: number };
  createdAt: Date;
};

/** Turns a stored analysis into what a shared page may show. */
export function toSharedReport(row: {
  score: number | null;
  report: string | null;
  evidence: unknown;
  createdAt: Date;
  job: { extracted: unknown };
}): SharedReport | null {
  const job = JobExtraction.safeParse(row.job.extracted);
  if (!job.success) return null;
  const evidence = (
    Array.isArray(row.evidence) ? row.evidence : []
  ) as Evidence[];
  const count = (s: Evidence["status"]) =>
    evidence.filter((e) => e.status === s).length;
  return {
    job: {
      title: job.data.title,
      company: job.data.company,
      seniority: job.data.seniority,
      remote: job.data.remote,
      location: job.data.location,
    },
    score: row.score,
    verdict: verdictOf(row.report),
    report: publicReportText(row.report),
    evidence,
    counts: { met: count("met"), partial: count("partial"), gap: count("gap") },
    createdAt: row.createdAt,
  };
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  apply: "Apply",
  plan: "Apply with a plan",
  skip: "Skip",
};
