import { describe, expect, test } from "bun:test";

import type { Evidence } from "./agent/evidence";
import { cleanProps, routePattern } from "./events";
import type { JobExtraction } from "./job-extraction";
import { cvUsesTerm, jobTerms, keywordCheck } from "./keywords";

const job: JobExtraction = {
  title: "Full-Stack Engineer",
  company: "Acme",
  seniority: "mid",
  remote: "remote",
  location: null,
  minYearsExperience: 3,
  mustHave: [
    "Strong TypeScript",
    "React",
    "PostgreSQL",
    "Kubernetes in production",
  ],
  niceToHave: ["GraphQL", "Figma"],
  stack: [
    "TypeScript",
    "React",
    "PostgreSQL",
    "Kubernetes",
    "GraphQL",
    "Figma",
    "Golang",
    "Go",
  ],
  salary: null,
};

const ev = (
  requirement: string,
  status: Evidence["status"],
  ref: string | null = null,
): Evidence => ({
  requirement,
  kind: "mustHave",
  status,
  proof: status === "gap" ? null : "x",
  source:
    status === "gap" ? { type: "none", ref: null } : { type: "repo", ref },
});

const cv = "Built React and TS apps. Led a team of 6. Shipped GraphQL APIs.";

describe("cvUsesTerm", () => {
  test("counts other spellings of the same thing", () => {
    expect(cvUsesTerm("TypeScript", cv)).toBe(true); // "TS"
    expect(cvUsesTerm("Kubernetes", "ran k8s clusters")).toBe(true);
    expect(cvUsesTerm("REST APIs", "Built REST and GraphQL APIs")).toBe(true);
    expect(cvUsesTerm("PostgreSQL", "Postgres and Prisma")).toBe(true);
  });

  test("everyday words don't count as technologies", () => {
    expect(cvUsesTerm("Go", "ready to go live in March")).toBe(false);
    expect(cvUsesTerm("Go", "Wrote Go services")).toBe(true);
    expect(cvUsesTerm("REST", "the rest of the team")).toBe(false);
    expect(cvUsesTerm("Next.js", "next steps with the client")).toBe(false);
    expect(cvUsesTerm("Node.js", "each node in the graph")).toBe(false);
  });
});

describe("jobTerms", () => {
  test("uses the post's technologies, one per spelling group", () => {
    expect(jobTerms(job)).toEqual([
      "TypeScript",
      "React",
      "PostgreSQL",
      "Kubernetes",
      "GraphQL",
      "Figma",
      "Golang",
    ]);
  });
});

describe("keywordCheck", () => {
  test("splits missing words into proven (add them) and real gaps", () => {
    const result = keywordCheck(
      job,
      [
        ev("PostgreSQL", "met", "jane/shop:prisma/schema.prisma"),
        ev("Kubernetes in production", "gap"),
        ev("Figma", "partial", "jane/site"),
      ],
      cv,
    );
    expect(result.present.map((t) => t.term)).toEqual([
      "TypeScript",
      "React",
      "GraphQL",
    ]);
    expect(result.addThese).toEqual([
      {
        term: "PostgreSQL",
        mustHave: true,
        proof: { status: "met", ref: "jane/shop:prisma/schema.prisma" },
      },
      {
        term: "Figma",
        mustHave: false,
        proof: { status: "partial", ref: "jane/site" },
      },
    ]);
    expect(result.missing.map((t) => t.term)).toEqual(["Kubernetes", "Golang"]);
    // Must-haves: TypeScript, React, PostgreSQL, Kubernetes → 2 of 4 in the CV.
    expect(result.coverageOf).toBe("must-have");
    expect(result.coverage).toBe(50);
    expect(result.total).toBe(7);
  });

  test("falls back to all terms when none is a must-have", () => {
    const result = keywordCheck({ ...job, mustHave: [] }, [], cv);
    expect(result.coverageOf).toBe("all");
    expect(result.coverage).toBe(Math.round((100 * 3) / 7));
  });
});

describe("events", () => {
  test("routePattern never stores ids or query strings", () => {
    expect(routePattern("/jobs/cmx3ajx8z0000itxk8ak156nu?tab=tailor")).toBe(
      "/jobs/[id]",
    );
    expect(routePattern("/api/analyses/cmwuoyzg50001j6xk6j56n0mz/cv")).toBe(
      "/api/analyses/[id]/cv",
    );
    expect(routePattern("/onboarding")).toBe("/onboarding");
    expect(routePattern("")).toBe("/");
  });

  test("cleanProps keeps small flat values only", () => {
    expect(
      cleanProps({
        source: "paste",
        n: 3,
        ok: true,
        nested: { a: 1 },
        "bad key": "x",
        long: "x".repeat(100),
      }),
    ).toEqual({ source: "paste", n: 3, ok: true, long: "x".repeat(60) });
    expect(cleanProps({})).toBeUndefined();
  });
});
