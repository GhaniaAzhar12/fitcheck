import { z } from "zod";

import type { Evidence } from "@/lib/agent/evidence";
import { ELIGIBILITY } from "@/lib/eligibility";
import { realEvidence } from "@/lib/requirements";

// A plan to close each gap: for every requirement the analysis couldn't
// prove, one small project that would prove it, an honest line for
// interviews today, and the CV line to add only once it's done. The model
// writes the plans; code decides which gaps get one.

export const MAX_GAPS = 6;

export const GapPlanOutput = z.object({
  gaps: z
    .array(
      z.object({
        id: z
          .string()
          .describe('The requirement\'s id from the list, e.g. "G2"'),
        project: z
          .object({
            title: z.string().min(5).max(120),
            steps: z.array(z.string().min(5).max(220)).min(2).max(5),
            hours: z
              .number()
              .int()
              .min(1)
              .max(60)
              .describe("Honest estimate of hours for someone with this CV"),
          })
          .nullable()
          .describe(
            "null when no project can prove it (e.g. a legal right to work)",
          ),
        sayNow: z
          .string()
          .min(20)
          .max(400)
          .describe(
            "What to say about this gap in an interview today, first person, honest",
          ),
        addOnceDone: z
          .string()
          .max(240)
          .nullable()
          .describe(
            "A CV bullet to add only after finishing the project, with no numbers; null if no project",
          ),
      }),
    )
    .max(MAX_GAPS + 2),
});

export type GapItem = {
  requirement: string;
  kind: Evidence["kind"];
  status: "gap" | "partial";
  project: { title: string; steps: string[]; hours: number } | null;
  sayNow: string;
  addOnceDone: string | null;
  /** Numbers in sayNow that aren't in the CV or evidence. */
  unverified: string[];
};

export const SavedGapPlan = z.object({
  gaps: z.array(
    z.object({
      requirement: z.string(),
      kind: z.enum(["mustHave", "niceToHave"]),
      status: z.enum(["gap", "partial"]),
      project: z
        .object({
          title: z.string(),
          steps: z.array(z.string()),
          hours: z.number(),
        })
        .nullable(),
      sayNow: z.string(),
      addOnceDone: z.string().nullable(),
      unverified: z.array(z.string()),
    }),
  ),
  provider: z.string(),
  modelId: z.string(),
  ms: z.number(),
  generatedAt: z.string(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
});
export type SavedGapPlan = z.infer<typeof SavedGapPlan>;

export function readGapPlan(value: unknown): SavedGapPlan | null {
  const parsed = SavedGapPlan.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The gaps worth a plan, most important first: must-have gaps, then
 * must-have partials, then nice-to-have gaps. At most MAX_GAPS.
 */
export function gapsToPlan(evidence: Evidence[]): Evidence[] {
  const rank = (e: Evidence) =>
    (e.kind === "mustHave" ? 0 : 2) + (e.status === "gap" ? 0 : 1);
  // Older analyses can hold application steps as "requirements".
  return realEvidence(evidence)
    .filter(
      (e) =>
        e.status !== "met" &&
        !(e.kind === "niceToHave" && e.status === "partial"),
    )
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_GAPS);
}

/** The id a requirement gets in the model's list: G1, G2… */
export const gapId = (index: number) => `G${index + 1}`;

/** The honest note for a right-to-work gap: no project can close it. */
export const ELIGIBILITY_NOTE =
  "This is a legal requirement, not a skill: no project can prove it. Ask the recruiter early whether they sponsor visas or hire through an employer of record, so you don't spend time on a role you can't take.";

/**
 * Keeps the model's plans only for gaps the analysis really found, in
 * that order; a right-to-work gap never gets a project; numbers in what to
 * say now are checked against the CV and evidence.
 */
export function finalizeGapPlan(
  wanted: Evidence[],
  output: z.infer<typeof GapPlanOutput>,
  checkNumbers: (text: string) => string[],
): GapItem[] {
  // Matched by id ("G1"…): models reword requirement names.
  const byId = new Map(output.gaps.map((g) => [g.id.trim().toUpperCase(), g]));
  const items: GapItem[] = [];
  for (const [i, e] of wanted.entries()) {
    const g = byId.get(gapId(i));
    const status = e.status === "gap" ? "gap" : "partial";
    if (ELIGIBILITY.test(e.requirement)) {
      items.push({
        requirement: e.requirement,
        kind: e.kind,
        status,
        project: null,
        sayNow: ELIGIBILITY_NOTE,
        addOnceDone: null,
        unverified: [],
      });
      continue;
    }
    if (!g) continue;
    items.push({
      requirement: e.requirement,
      kind: e.kind,
      status,
      project: g.project
        ? {
            title: g.project.title.trim(),
            steps: g.project.steps.map((s) => s.trim()).slice(0, 5),
            hours: g.project.hours,
          }
        : null,
      sayNow: g.sayNow.trim(),
      // A CV line about future work must not carry numbers yet.
      addOnceDone:
        g.project && g.addOnceDone
          ? g.addOnceDone.replace(/\s+/g, " ").trim()
          : null,
      unverified: checkNumbers(g.sayNow),
    });
  }
  return items;
}
