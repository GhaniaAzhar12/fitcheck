import type { RunStatusResponse } from "@/app/api/analysis-runs/[id]/route";
import type { RunProgress } from "@/lib/analysis-queue";

/** Plain words for what the agent is doing right now. */
export function describeRun(
  progress: RunProgress | null,
  status: RunStatusResponse | null,
) {
  if (status?.status === "QUEUED" && status.retryAt) {
    const wait = Math.max(
      0,
      Math.round((Date.parse(status.retryAt) - Date.now()) / 1000),
    );
    return `The AI was busy. Trying again${wait ? ` in ${wait}s` : ""} (attempt ${status.attempts + 1} of 3)…`;
  }
  if (!progress || progress.stage === "queued") return "Starting…";
  if (progress.stage === "preparing") return "Getting your CV ready to search…";
  if (progress.stage === "judging")
    return "Judging each requirement against what it found…";
  if (progress.stage === "retrying") return "The AI was busy. Trying again…";
  const last = progress.last ?? "";
  const quoted = last.match(/"(.+)"$/)?.[1];
  const what = last.startsWith("search_cv")
    ? `searching your CV for "${quoted}"`
    : last.startsWith("list_repo_files")
      ? `listing files in ${quoted}`
      : last.startsWith("read_file")
        ? `reading ${quoted}`
        : "searching your CV and code";
  return `Step ${progress.step ?? 1}: ${what}…`;
}
