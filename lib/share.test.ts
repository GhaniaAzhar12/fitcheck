import { describe, expect, test } from "bun:test";

import { routePattern } from "./events";
import {
  isShareToken,
  newShareToken,
  publicReportText,
  toSharedReport,
  verdictOf,
} from "./share";

const REPORT = `## Verdict: Apply with a plan
Your score is 62/100.

## Your strongest points
- Led a React platform build [cv: EXPERIENCE]

## Gaps to address
- Kubernetes: build a small deploy.

## Pitch
I'm Jane, and I'd love to bring my React work to Acme.`;

describe("share tokens", () => {
  test("are 24 URL-safe characters and never repeat", () => {
    const tokens = new Set(Array.from({ length: 200 }, newShareToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(isShareToken(t)).toBe(true);
  });

  test("anything else is refused before a lookup", () => {
    expect(isShareToken("short")).toBe(false);
    expect(isShareToken("a".repeat(24))).toBe(true);
    expect(isShareToken(`${"a".repeat(23)}/`)).toBe(false);
    expect(isShareToken(`${"a".repeat(23)}' OR 1=1`)).toBe(false);
  });

  test("page views store /r/[token], never the token", () => {
    expect(routePattern(`/r/${newShareToken()}`)).toBe("/r/[token]");
  });
});

describe("public report", () => {
  test("drops the pitch, which is written in the person's voice", () => {
    const text = publicReportText(REPORT) ?? "";
    expect(text).toContain("## Gaps to address");
    expect(text).not.toContain("Pitch");
    expect(text).not.toContain("I'm Jane");
    expect(publicReportText(null)).toBeNull();
  });

  test("reads the verdict", () => {
    expect(verdictOf(REPORT)).toBe("plan");
    expect(verdictOf("## Verdict: **Skip**\nNo.")).toBe("skip");
    expect(verdictOf(null)).toBeNull();
  });

  test("keeps only public fields and counts the evidence", () => {
    const shared = toSharedReport({
      score: 62,
      report: REPORT,
      createdAt: new Date("2026-12-01"),
      evidence: [
        {
          requirement: "React",
          kind: "mustHave",
          status: "met",
          proof: "x",
          source: { type: "cv", ref: "EXPERIENCE" },
        },
        {
          requirement: "Kubernetes",
          kind: "mustHave",
          status: "gap",
          proof: null,
          source: { type: "none", ref: null },
        },
      ],
      job: {
        extracted: {
          title: "Frontend Developer",
          company: "Acme",
          seniority: "mid",
          remote: "remote",
          location: null,
          minYearsExperience: 3,
          mustHave: ["React", "Kubernetes"],
          niceToHave: [],
          stack: ["React"],
          salary: "£70k",
        },
      },
    });
    expect(shared?.job).toEqual({
      title: "Frontend Developer",
      company: "Acme",
      seniority: "mid",
      remote: "remote",
      location: null,
    });
    expect(shared?.counts).toEqual({ met: 1, partial: 0, gap: 1 });
    expect(shared?.verdict).toBe("plan");
    expect(shared?.report).not.toContain("I'm Jane");
    expect(JSON.stringify(shared)).not.toContain("£70k");
  });
});
