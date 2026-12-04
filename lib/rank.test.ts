import { describe, expect, test } from "bun:test";

import type { Evidence } from "./agent/evidence";
import { fitCall, type RankInput, rankJobs } from "./rank";

const ev = (
  requirement: string,
  status: Evidence["status"],
  kind: Evidence["kind"] = "mustHave",
): Evidence => ({
  requirement,
  kind,
  status,
  proof: status === "gap" ? null : "x",
  source:
    status === "gap"
      ? { type: "none", ref: null }
      : { type: "cv", ref: "EXPERIENCE" },
});

const job = (
  jobId: string,
  score: number | null,
  evidence: Evidence[],
  state: RankInput["state"] = "done",
): RankInput => ({
  jobId,
  title: jobId,
  company: null,
  state,
  score,
  evidence,
});

describe("fitCall", () => {
  test("follows the report's verdict rules", () => {
    expect(fitCall(82, [ev("React", "met")]).verdict).toBe("apply");
    expect(fitCall(70, []).verdict).toBe("apply");
    expect(fitCall(69, []).verdict).toBe("plan");
    expect(fitCall(45, []).verdict).toBe("plan");
    expect(fitCall(44, []).verdict).toBe("skip");
    expect(fitCall(null, []).verdict).toBe("skip");
  });

  test("application steps from older extractions aren't must-have gaps", () => {
    const call = fitCall(50, [
      ev("Include pineapple in email", "gap"),
      ev("Complete take-home assignment", "gap"),
      ev("AWS", "gap"),
    ]);
    expect(call.mustGaps).toEqual(["AWS"]);
  });

  test("a missing right to work is a blocker whatever the score", () => {
    const call = fitCall(90, [
      ev("React", "met"),
      ev("Authorized to work in the US", "gap"),
    ]);
    expect(call).toMatchObject({
      verdict: "skip",
      blocker: "Authorized to work in the US",
    });
    // A nice-to-have gap or a proven visa isn't.
    expect(
      fitCall(90, [ev("Visa sponsorship", "gap", "niceToHave")]).blocker,
    ).toBeNull();
    expect(fitCall(90, [ev("UK right to work", "met")]).blocker).toBeNull();
  });
});

describe("rankJobs", () => {
  test("apply, then plan, then skip, blockers last; higher scores first", () => {
    const ranked = rankJobs([
      job("skip-low", 30, []),
      job("plan", 60, [ev("Go", "gap")]),
      job("blocked", 88, [ev("Right to work in the UK", "gap")]),
      job("apply-75", 75, []),
      job("apply-90", 90, [ev("React", "met")]),
      job("skip-40", 40, []),
    ]);
    expect(ranked.map((r) => r.jobId)).toEqual([
      "apply-90",
      "apply-75",
      "plan",
      "skip-40",
      "skip-low",
      "blocked",
    ]);
  });

  test("ties go to fewer must-have gaps, then the order given", () => {
    const ranked = rankJobs([
      job("two-gaps", 60, [ev("Go", "gap"), ev("Rust", "gap")]),
      job("one-gap", 60, [ev("Go", "gap")]),
      job("one-gap-later", 60, [ev("Rust", "gap")]),
    ]);
    expect(ranked.map((r) => r.jobId)).toEqual([
      "one-gap",
      "one-gap-later",
      "two-gaps",
    ]);
  });

  test("running and failed jobs come after the ranked ones", () => {
    const ranked = rankJobs([
      job("running", null, [], "pending"),
      {
        ...job("failed", null, [], "failed"),
        error: "The free AI quota is used up for now.",
      },
      job("done", 50, []),
    ]);
    expect(ranked.map((r) => [r.jobId, r.reason])).toEqual([
      ["done", "Every must-have proven (0 proven in all)"],
      ["running", "Analysing…"],
      ["failed", "The free AI quota is used up for now."],
    ]);
  });

  test("reasons name the gaps", () => {
    const [r] = rankJobs([
      job("x", 55, [
        ev("Go", "gap"),
        ev("Rust", "gap"),
        ev("AWS", "gap"),
        ev("React", "met"),
      ]),
    ]);
    expect(r.reason).toBe("3 must-have gaps: Go, Rust and 1 more");
    expect(
      rankJobs([job("b", 90, [ev("Work permit for Germany", "gap")])])[0]
        .reason,
    ).toBe("Hard blocker: Work permit for Germany");
  });
});
