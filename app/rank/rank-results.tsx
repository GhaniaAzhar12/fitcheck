"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RunStatusResponse } from "@/app/api/analysis-runs/[id]/route";
import { describeRun } from "@/app/jobs/[id]/progress-text";
import { aiFormFields, loadAiSettings } from "@/lib/ai-settings";
import type { RunProgress } from "@/lib/analysis-queue";
import type { FitCall } from "@/lib/rank";
import { cn } from "@/lib/utils";

export type ResultRow = {
  jobId: string;
  title: string;
  company: string | null;
  state: "done" | "pending" | "failed" | "none";
  score: number | null;
  call: FitCall | null;
  reason: string;
  run: {
    status: RunStatusResponse["status"];
    attempts: number;
    progress: RunProgress | null;
    retryAt: string | null;
  } | null;
};

const VERDICT = {
  apply: { label: "Apply", style: "border-met/30 bg-met/10 text-met" },
  plan: {
    label: "Apply with a plan",
    style: "border-partial/30 bg-partial/10 text-partial",
  },
  skip: { label: "Skip", style: "border-gap/30 bg-gap/10 text-gap" },
} as const;

/** The ranked list, refreshed every 2 s while any job is still analysing. */
export function RankResults({
  jobIds,
  initial,
}: {
  jobIds: string[];
  initial: ResultRow[];
}) {
  const [rows, setRows] = useState(initial);
  const [needsKey, setNeedsKey] = useState(false);
  const busy = rows.some((r) => r.state === "pending");

  useEffect(() => {
    if (!busy) return;
    const fields = aiFormFields(loadAiSettings());
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const form = new FormData();
        for (const id of jobIds) form.append("jobId", id);
        for (const [k, v] of Object.entries(fields)) form.set(k, v);
        const res = await fetch("/api/rank", { method: "POST", body: form });
        if (res.ok && !stopped) {
          const data = (await res.json()) as {
            rows: ResultRow[];
            needsKey: boolean;
          };
          setRows(data.rows);
          setNeedsKey(data.needsKey);
          if (!data.rows.some((r) => r.state === "pending")) return;
        }
      } catch {
        // A dropped request: try again next tick.
      }
      if (!stopped) timer = setTimeout(check, 2000);
    };
    timer = setTimeout(check, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [busy, jobIds]);

  const done = rows.filter((r) => r.state === "done").length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {busy
          ? `${done} of ${rows.length} ranked. The rest are analysing one at a time; you can leave this page.`
          : `Ranked ${done} job${done === 1 ? "" : "s"}, best fit first.`}
      </p>
      {needsKey ? (
        <p role="alert" className="text-sm text-partial">
          Some analyses use your own API key, which only the browser you started
          them from has. Open Fitcheck there to finish them.
        </p>
      ) : null}
      <ol className="flex flex-col divide-y rounded-xl border bg-card">
        {rows.map((row, i) => {
          const verdict = row.call ? VERDICT[row.call.verdict] : null;
          return (
            <li key={row.jobId} className="flex gap-4 px-4 py-4">
              <span className="w-6 shrink-0 pt-0.5 text-lg font-semibold tabular-nums text-muted-foreground">
                {row.state === "done" ? i + 1 : "·"}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <Link
                    href={`/jobs/${row.jobId}`}
                    className="font-medium hover:underline"
                  >
                    {row.title}
                  </Link>
                  {row.company ? (
                    <span className="text-sm text-muted-foreground">
                      {row.company}
                    </span>
                  ) : null}
                </div>
                <p
                  className={cn(
                    "text-sm",
                    row.call?.blocker || row.state === "failed"
                      ? "text-gap"
                      : "text-muted-foreground",
                  )}
                >
                  {row.state === "pending"
                    ? describeRun(
                        row.run?.progress ?? null,
                        row.run
                          ? { ...row.run, error: null, needsKey: false }
                          : null,
                      )
                    : row.reason}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                {row.state === "done" ? (
                  <>
                    <span className="text-xl font-semibold tabular-nums">
                      {row.score ?? "–"}
                      <span className="text-sm font-normal text-muted-foreground">
                        /100
                      </span>
                    </span>
                    {verdict ? (
                      <span
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-xs font-semibold",
                          verdict.style,
                        )}
                      >
                        {verdict.label}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {row.state === "pending"
                      ? "analysing"
                      : row.state === "failed"
                        ? "failed"
                        : "waiting"}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        Order: Apply first, then Apply with a plan, then Skip; a missing right
        to work puts a job last whatever its score. Within each group, higher
        scores first. Same rules as the written report, applied in code.
      </p>
    </div>
  );
}
