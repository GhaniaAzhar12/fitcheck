import "server-only";

import { generateText, Output } from "ai";

import type { Evidence } from "@/lib/agent/evidence";
import type { AiChoice } from "@/lib/ai-choice";
import type { JobExtraction } from "@/lib/job-extraction";
import { getModel, MODEL_RETRIES } from "@/lib/model";
import { evidenceNotes, tailorSources } from "@/lib/tailor";
import { unverifiedNumbers } from "@/lib/tailor-check";
import { telemetry } from "@/lib/telemetry";
import { fence, UNTRUSTED_RULE } from "@/lib/untrusted";

import {
  finalizeGapPlan,
  GapPlanOutput,
  gapId,
  gapsToPlan,
  type SavedGapPlan,
} from "./gap-plan";

const TIMEOUT_MS = 120_000;
const MAX_CV_CHARS = 12_000;

const INSTRUCTIONS = `You help a job seeker close the gaps between their CV and one job.

For each requirement in the list you're given (return its id), write:
- project: ONE small, concrete project that would genuinely prove this requirement, sized for someone with this CV. 2 to 5 steps, each a specific action (what to build or do, with which tool). Prefer something that becomes a public repo or a short write-up they can link. Honest hours estimate. If the requirement is a matter of years of experience or seniority, make the project the closest proof of the skill involved and say plainly in sayNow that years can't be shortcut.
- sayNow: what to say about this gap in an interview TODAY, first person, honest. Name related experience from the CV if there is any. Never claim the skill, never say they are already learning or doing something unless the CV says so. One to three sentences.
- addOnceDone: a CV bullet they may add ONLY after finishing the project, describing what they will have built. No numbers, no invented results or users.

Rules:
- Use only the CV and evidence for facts about the person. Never invent employers, projects, numbers or experience.
- Keep each requirement's text exactly as given.
- Prefer free tools and official documentation. Don't include links.

${UNTRUSTED_RULE}`;

export async function generateGapPlan({
  job,
  evidence,
  cvText,
  aiChoice,
}: {
  job: JobExtraction;
  evidence: Evidence[];
  cvText: string;
  aiChoice?: AiChoice;
}): Promise<SavedGapPlan> {
  const wanted = gapsToPlan(evidence);
  const { provider, modelId, model } = getModel(aiChoice);
  const started = Date.now();
  const meta = {
    provider,
    modelId,
    generatedAt: new Date().toISOString(),
  };
  if (!wanted.length)
    return { gaps: [], ...meta, ms: 0, inputTokens: 0, outputTokens: 0 };

  const { output, usage } = await generateText({
    telemetry: telemetry("gap-plan"),
    model,
    instructions: INSTRUCTIONS,
    prompt: [
      fence(
        "job_details",
        `Job: ${job.title}${job.company ? ` at ${job.company}` : ""} (${job.seniority})\nStack: ${job.stack.join(", ") || "not stated"}`,
      ),
      `Requirements to plan for, each with its id:\n${fence(
        "requirements",
        evidenceNotes(wanted)
          .split("\n")
          .map((line, i) => `${gapId(i)} ${line.replace(/^- /, "")}`)
          .join("\n"),
      )}`,
      `Candidate's CV:\n${fence("cv", cvText.slice(0, MAX_CV_CHARS))}`,
    ].join("\n\n"),
    output: Output.object({ schema: GapPlanOutput, name: "gap_plan" }),
    temperature: 0.3,
    maxRetries: MODEL_RETRIES,
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const sources = tailorSources(cvText, evidence);
  return {
    gaps: finalizeGapPlan(wanted, output, (t) => unverifiedNumbers(t, sources)),
    ...meta,
    ms: Date.now() - started,
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
  };
}
