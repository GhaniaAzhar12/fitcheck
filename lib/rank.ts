import type { Evidence } from "@/lib/agent/evidence";
import { ELIGIBILITY } from "@/lib/eligibility";
import type { Verdict } from "@/lib/report-blocks";
import { realEvidence } from "@/lib/requirements";

// Ranks several jobs for one person: which to apply to first. Pure code, the
// same rules the written report follows (lib/fit-report.ts), so it's instant,
// free and gives the same order every time.

export type FitCall = {
  verdict: Verdict;
  /** A must-have that can't be fixed soon, e.g. work authorisation. */
  blocker: string | null;
  mustGaps: string[];
  proven: number;
};

/** The report's verdict rules, applied to a score and its evidence. */
export function fitCall(score: number | null, evidence: Evidence[]): FitCall {
  const mustGaps = realEvidence(evidence)
    .filter((e) => e.kind === "mustHave" && e.status === "gap")
    .map((e) => e.requirement);
  const blocker = mustGaps.find((r) => ELIGIBILITY.test(r)) ?? null;
  const s = score ?? 0;
  const verdict: Verdict =
    blocker || s < 45 ? "skip" : s >= 70 ? "apply" : "plan";
  return {
    verdict,
    blocker,
    mustGaps,
    proven: evidence.filter((e) => e.status === "met").length,
  };
}

export type RankInput = {
  jobId: string;
  title: string;
  company: string | null;
  /** done: analysed; pending: queued or running; failed; none: not started. */
  state: "done" | "pending" | "failed" | "none";
  score: number | null;
  evidence: Evidence[];
  error?: string | null;
};

export type RankedJob = RankInput & {
  call: FitCall | null;
  /** One line on why it sits where it does. */
  reason: string;
};

const TIER: Record<Verdict, number> = { apply: 0, plan: 1, skip: 2 };

function reasonFor(call: FitCall): string {
  if (call.blocker) return `Hard blocker: ${call.blocker}`;
  if (!call.mustGaps.length)
    return `Every must-have proven (${call.proven} proven in all)`;
  const shown = call.mustGaps.slice(0, 2).join(", ");
  const more =
    call.mustGaps.length > 2 ? ` and ${call.mustGaps.length - 2} more` : "";
  return `${call.mustGaps.length} must-have gap${call.mustGaps.length === 1 ? "" : "s"}: ${shown}${more}`;
}

/**
 * Apply first, then apply-with-a-plan, then skip; blockers go to the end of
 * the skips. Within a group, higher scores first, then fewer must-have gaps.
 * Jobs still running or that failed come last, in the order given.
 */
export function rankJobs(items: RankInput[]): RankedJob[] {
  const ranked = items.map((item): RankedJob => {
    if (item.state !== "done") {
      return {
        ...item,
        call: null,
        reason:
          item.state === "failed"
            ? (item.error ?? "The analysis failed.")
            : item.state === "pending"
              ? "Analysing…"
              : "Not analysed yet",
      };
    }
    const call = fitCall(item.score, item.evidence);
    return { ...item, call, reason: reasonFor(call) };
  });

  const order = (r: RankedJob) =>
    r.call ? TIER[r.call.verdict] * 2 + (r.call.blocker ? 1 : 0) : 10;
  return ranked
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        order(a.r) - order(b.r) ||
        (b.r.score ?? -1) - (a.r.score ?? -1) ||
        (a.r.call?.mustGaps.length ?? 0) - (b.r.call?.mustGaps.length ?? 0) ||
        a.i - b.i,
    )
    .map(({ r }) => r);
}
