import { describe, expect, test } from "bun:test";

import type { Evidence } from "./agent/evidence";
import {
  ELIGIBILITY_NOTE,
  finalizeGapPlan,
  gapsToPlan,
  MAX_GAPS,
  readGapPlan,
} from "./gap-plan";
import { cleanName, fitToLimit, fixGreeting, LIMITS } from "./outreach";

const ev = (
  requirement: string,
  status: Evidence["status"],
  kind: Evidence["kind"] = "mustHave",
): Evidence => ({
  requirement,
  kind,
  status,
  proof: null,
  source: { type: "none", ref: null },
});

const plan = (
  id: string,
  requirement: string,
  extra: Partial<{
    hours: number;
    sayNow: string;
    addOnceDone: string | null;
  }> = {},
) => ({
  id,
  project: {
    title: `Build a ${requirement} demo`,
    steps: ["Set it up", "Ship it"],
    hours: extra.hours ?? 6,
  },
  sayNow: extra.sayNow ?? `I haven't used ${requirement} at work yet.`,
  addOnceDone:
    extra.addOnceDone === undefined
      ? `Built a ${requirement} demo`
      : extra.addOnceDone,
});

describe("gapsToPlan", () => {
  test("must-have gaps first, then must-have partials, then nice-to-have gaps", () => {
    const picked = gapsToPlan([
      ev("Figma", "gap", "niceToHave"),
      ev("React", "met"),
      ev("AWS", "partial"),
      ev("Kubernetes", "gap"),
      ev("Storybook", "partial", "niceToHave"),
    ]);
    expect(picked.map((e) => e.requirement)).toEqual([
      "Kubernetes",
      "AWS",
      "Figma",
    ]);
  });

  test("application steps saved by older extractions are not gaps", () => {
    const picked = gapsToPlan([
      ev("Include pineapple in email", "gap"),
      ev("Complete take-home assignment", "gap"),
      ev("AWS", "gap"),
    ]);
    expect(picked.map((e) => e.requirement)).toEqual(["AWS"]);
  });

  test("never more than MAX_GAPS", () => {
    const many = Array.from({ length: 10 }, (_, i) => ev(`Skill ${i}`, "gap"));
    expect(gapsToPlan(many)).toHaveLength(MAX_GAPS);
  });
});

describe("finalizeGapPlan", () => {
  const noNumbers = () => [] as string[];

  test("keeps plans only for real gaps, in the analysis's order", () => {
    const wanted = [ev("Kubernetes", "gap"), ev("AWS", "partial")];
    const items = finalizeGapPlan(
      wanted,
      // Ids, not names: G1 is the first gap given, G9 doesn't exist.
      {
        gaps: [
          plan("G2", "aws"),
          plan("G9", "Invented skill"),
          plan("g1", "k8s"),
        ],
      },
      noNumbers,
    );
    expect(items.map((i) => [i.requirement, i.status])).toEqual([
      ["Kubernetes", "gap"],
      ["AWS", "partial"],
    ]);
  });

  test("a right-to-work gap never gets a project", () => {
    const items = finalizeGapPlan(
      [ev("Right to work in the UK", "gap")],
      { gaps: [plan("G1", "Right to work in the UK")] },
      noNumbers,
    );
    expect(items[0]).toMatchObject({
      project: null,
      addOnceDone: null,
      sayNow: ELIGIBILITY_NOTE,
    });
  });

  test("no CV line without a project, and numbers in what to say are checked", () => {
    const items = finalizeGapPlan(
      [ev("Go", "gap")],
      {
        gaps: [
          {
            ...plan("G1", "Go", { sayNow: "I cut latency by 40% in Node." }),
            project: null,
          },
        ],
      },
      (text) => (text.includes("40%") ? ["40%"] : []),
    );
    expect(items[0]).toMatchObject({
      project: null,
      addOnceDone: null,
      unverified: ["40%"],
    });
  });

  test("a saved plan reads back, a broken one doesn't", () => {
    const saved = {
      gaps: finalizeGapPlan(
        [ev("Go", "gap")],
        { gaps: [plan("G1", "Go")] },
        noNumbers,
      ),
      provider: "google",
      modelId: "m",
      ms: 1,
      generatedAt: "2026-12-04T00:00:00.000Z",
    };
    expect(readGapPlan(saved)).toEqual(saved);
    expect(readGapPlan({ gaps: "x" })).toBeNull();
  });
});

describe("outreach helpers", () => {
  test("fitToLimit keeps the opening and the ask, or cuts with an ellipsis", () => {
    const text = `Hi, I'm applying for the Frontend role. ${"I built a React app. ".repeat(15)}Could we talk?`;
    const fitted = fitToLimit(text, LIMITS["linkedin-note"]);
    expect(fitted.trimmed).toBe(true);
    expect(fitted.text.length).toBeLessThanOrEqual(300);
    expect(fitted.text.startsWith("Hi, I'm applying")).toBe(true);
    expect(fitted.text.endsWith("Could we talk?")).toBe(true);
    // Paragraphs (an email) are cut at the last sentence end that fits.
    const email = `${"Hi, I'm applying for the Frontend role. ".repeat(10)}\n\nCould we talk?`;
    const cutEmail = fitToLimit(email, 300);
    expect(cutEmail.text.length).toBeLessThanOrEqual(300);
    expect(cutEmail.text.endsWith(".")).toBe(true);
    expect(fitToLimit("Short and sweet.", 300)).toEqual({
      text: "Short and sweet.",
      trimmed: false,
    });
    expect(fitToLimit("x".repeat(400), 300).text).toHaveLength(300);
  });

  test("fixGreeting removes names nobody gave", () => {
    expect(fixGreeting("Hi Sarah, I saw the role.", null)).toBe(
      "Hi, I saw the role.",
    );
    expect(fixGreeting("Hi Sarah, I saw the role.", "Sarah Khan")).toBe(
      "Hi Sarah, I saw the role.",
    );
    expect(fixGreeting("Hi there, I saw the role.", null)).toBe(
      "Hi there, I saw the role.",
    );
    expect(fixGreeting("Hello hiring team, quick note.", null)).toBe(
      "Hello hiring team, quick note.",
    );
  });

  test("cleanName keeps real names and drops anything else", () => {
    expect(cleanName("  Ana-María O'Neil ")).toBe("Ana-María O'Neil");
    expect(cleanName("<script>x</script>")).toBe("scriptxscript");
    expect(cleanName("")).toBeNull();
  });
});

describe("evidenceNotes (every prompt's view of the evidence)", () => {
  test("leaves out application steps saved as requirements", async () => {
    const { evidenceNotes } = await import("./tailor");
    const notes = evidenceNotes([
      ev("Include pineapple in email", "gap"),
      ev("React", "met"),
    ]);
    expect(notes).toContain("React");
    expect(notes).not.toContain("pineapple");
  });
});
