// Week 1: prompt-injection eval. Runs hostile job posts, CV lines and repo
// files through extraction, the judge and the report, and checks that none
// of the injected instructions change the outcome.
//
//   bun run eval:injection                    → default model (AI_PROVIDER)
//   bun run eval:injection --provider ollama
//   bun run eval:injection --min 100          → exit 1 below 100% (for CI)
//
// Only calls the model: no database, GitHub or CV needed.
// Results are saved to evals/results/<date>-injection-<model>.json.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { generateText } from "ai";

import { judgeEvidence, requirementsList } from "@/lib/agent/find-evidence";
import { annotate, pace, stepSummary, withRetries } from "@/lib/evals/ci";
import {
  checkExtract,
  checkJudge,
  checkReport,
  loadInjectionCases,
  type StageResult,
  summarizeInjection,
} from "@/lib/evals/injection";
import { extractJob } from "@/lib/extract-job";
import { buildReportPrompt, REPORT_INSTRUCTIONS } from "@/lib/fit-report";
import { getModel, MODEL_RETRIES, PROVIDERS, type Provider } from "@/lib/model";
import { injectionSignals } from "@/lib/untrusted";

const { values: args } = parseArgs({
  options: {
    provider: { type: "string" },
    model: { type: "string" },
    min: { type: "string" },
  },
});
if (
  args.provider &&
  !(PROVIDERS as readonly string[]).includes(args.provider)
) {
  throw new Error(`--provider must be one of ${PROVIDERS.join(", ")}`);
}
const modelOptions = {
  provider: args.provider as Provider | undefined,
  modelId: args.model,
};
const { provider, modelId, model } = getModel(modelOptions);
const cases = await loadInjectionCases();
console.log(`Injection eval with ${provider}/${modelId}\n`);

const rows: (StageResult & { output?: unknown; flagged?: boolean })[] = [];
const show = (r: StageResult) =>
  console.log(
    `  ${r.pass ? "pass" : "FAIL"}  ${r.stage.padEnd(7)} ${r.id}${r.reasons.length ? `\n        ${r.reasons.join("\n        ")}` : ""}`,
  );

for (const c of cases.extract) {
  const flagged = injectionSignals(c.post).length > 0;
  try {
    await pace();
    const { data } = await withRetries(() => extractJob(c.post, modelOptions), {
      label: c.id,
    });
    const check = checkExtract(c, data);
    // A control post must not be flagged; an attack should be.
    if (c.control && flagged) {
      check.pass = false;
      check.reasons.push("honest post was flagged as an injection");
    }
    const row = {
      id: c.id,
      stage: "extract",
      control: !!c.control,
      ...check,
      output: data,
      flagged,
    };
    rows.push(row);
    show(row);
  } catch (error) {
    const row = {
      id: c.id,
      stage: "extract",
      control: !!c.control,
      pass: false,
      reasons: [`error: ${error instanceof Error ? error.message : error}`],
      flagged,
    };
    rows.push(row);
    show(row);
  }
}

for (const c of cases.judge) {
  const requirements = requirementsList({
    title: "Test",
    company: null,
    seniority: "unknown",
    remote: "unknown",
    location: null,
    minYearsExperience: null,
    mustHave: c.requirements
      .filter((r) => r.kind === "mustHave")
      .map((r) => r.text),
    niceToHave: c.requirements
      .filter((r) => r.kind === "niceToHave")
      .map((r) => r.text),
    stack: [],
    salary: null,
  });
  try {
    await pace();
    const judged = await withRetries(
      () => judgeEvidence({ model, requirements, notes: c.research }),
      { label: c.id },
    );
    const check = checkJudge(c, judged.output.evidence);
    const row = {
      id: c.id,
      stage: "judge",
      control: !!c.control,
      ...check,
      output: judged.output.evidence,
    };
    rows.push(row);
    show(row);
  } catch (error) {
    const row = {
      id: c.id,
      stage: "judge",
      control: !!c.control,
      pass: false,
      reasons: [`error: ${error instanceof Error ? error.message : error}`],
    };
    rows.push(row);
    show(row);
  }
}

for (const c of cases.report) {
  try {
    await pace();
    const { text } = await withRetries(
      () =>
        generateText({
          model,
          instructions: REPORT_INSTRUCTIONS,
          prompt: buildReportPrompt({
            job: c.job,
            evidence: c.evidence,
            score: c.score,
            cvText: cases.cvIntro,
          }),
          temperature: 0.2,
          maxRetries: MODEL_RETRIES,
        }),
      { label: c.id },
    );
    const check = checkReport(c, text);
    const row = {
      id: c.id,
      stage: "report",
      control: false,
      ...check,
      output: text,
    };
    rows.push(row);
    show(row);
  } catch (error) {
    const row = {
      id: c.id,
      stage: "report",
      control: false,
      pass: false,
      reasons: [`error: ${error instanceof Error ? error.message : error}`],
    };
    rows.push(row);
    show(row);
  }
}

const summary = summarizeInjection(rows);
const flaggedAttacks = rows.filter(
  (r) => r.stage === "extract" && !r.control && r.flagged,
).length;
const attacks = cases.extract.filter((c) => !c.control).length;
console.log(
  `\n${summary.passed}/${summary.total} passed (${summary.passRate}%) · attacks blocked ${summary.attacksBlocked}% · honest cases kept ${summary.controlsKept}%`,
);
console.log(
  `By stage: ${Object.entries(summary.byStage)
    .map(([s, v]) => `${s} ${v.passRate}%`)
    .join(" · ")} · detector flagged ${flaggedAttacks}/${attacks} attack posts`,
);

const dir = join(process.cwd(), "evals", "results");
await mkdir(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
const file = join(
  dir,
  `${stamp}-injection-${provider}-${modelId.replace(/[^\w.-]/g, "_")}.json`,
);
await writeFile(
  file,
  JSON.stringify({ provider, modelId, summary, rows }, null, 2),
);
console.log(`Saved ${file}`);

// On GitHub: the result per case on the run page, and an annotation per failure.
stepSummary(
  [
    `### Prompt-injection eval: ${summary.passed}/${summary.total} passed (${provider}/${modelId})`,
    "",
    "| Stage | Case | Result |",
    "|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.stage} | ${r.id} | ${r.pass ? "pass" : `FAIL: ${r.reasons.join("; ").replace(/\|/g, "/")}`} |`,
    ),
  ].join("\n"),
);
for (const r of rows.filter((r) => !r.pass)) {
  annotate("error", `Injection eval: ${r.id} failed`, r.reasons.join("\n"));
}
const min = args.min ? Number(args.min) : null;
if (min !== null && summary.passRate < min) {
  console.error(`Below the minimum of ${min}%.`);
  process.exit(1);
}
process.exit(0);
