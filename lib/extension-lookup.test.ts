import { describe, expect, test } from "bun:test";

import {
  allowedOrigin,
  FINGERPRINT,
  findByFingerprint,
  toLookupJob,
} from "./extension-lookup";
import { jobUrlFingerprint } from "./job-url";

const extracted = {
  title: "Frontend Engineer",
  company: "Northwind Labs",
  seniority: "mid",
  remote: "remote",
  location: null,
  minYearsExperience: 3,
  salary: null,
  mustHave: ["React"],
  niceToHave: [],
  stack: ["React"],
};

describe("jobUrlFingerprint", () => {
  test("the same job link matches without tracking, www or a #fragment", async () => {
    const a = await jobUrlFingerprint(
      "https://www.jobs.example.com/frontend-engineer/?utm_source=x#apply",
    );
    const b = await jobUrlFingerprint(
      "https://jobs.example.com/frontend-engineer",
    );
    expect(a).toBe(b);
    expect(FINGERPRINT.test(a ?? "")).toBe(true);
    expect(await jobUrlFingerprint("https://jobs.example.com/other")).not.toBe(
      a,
    );
    expect(await jobUrlFingerprint("not a link")).toBeNull();
  });
});

describe("lookup", () => {
  test("finds the saved job by fingerprint", async () => {
    const jobs = [
      { id: "1", url: null },
      { id: "2", url: "https://jobs.example.com/a" },
      { id: "3", url: "https://jobs.example.com/b?ref=feed" },
    ];
    const fp = await jobUrlFingerprint("https://jobs.example.com/b");
    expect((await findByFingerprint(jobs, fp ?? ""))?.id).toBe("3");
    expect(await findByFingerprint(jobs, "0".repeat(64))).toBeNull();
  });

  test("returns the latest verdict, and nothing else about the job", () => {
    const job = toLookupJob({
      id: "j1",
      url: "https://jobs.example.com/a",
      extracted,
      analyses: [{ score: 78, evidence: [] }],
    });
    expect(job).toEqual({
      id: "j1",
      title: "Frontend Engineer",
      company: "Northwind Labs",
      score: 78,
      verdict: "apply",
    });
    expect(
      toLookupJob({ id: "j2", url: null, extracted, analyses: [] }),
    ).toMatchObject({ score: null, verdict: null });
  });

  test("a right-to-work gap is a skip, whatever the score", () => {
    const job = toLookupJob({
      id: "j3",
      url: null,
      extracted,
      analyses: [
        {
          score: 81,
          evidence: [
            {
              requirement: "Right to work in the US",
              kind: "mustHave",
              status: "gap",
              proof: null,
              source: { type: "none", ref: null },
            },
          ],
        },
      ],
    });
    expect(job.verdict).toBe("skip");
  });

  test("only extension pages may ask", () => {
    expect(allowedOrigin("chrome-extension://abcdefghijklmnop")).toBe(true);
    expect(allowedOrigin("moz-extension://0b1c-22d3")).toBe(true);
    expect(allowedOrigin(null)).toBe(true);
    expect(allowedOrigin("https://evil.example")).toBe(false);
    expect(allowedOrigin("chrome-extension://x/../evil")).toBe(false);
  });
});
