"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import type { RunStatusResponse } from "@/app/api/analysis-runs/[id]/route";
import { Button } from "@/components/ui/button";
import { aiFormFields, loadAiSettings } from "@/lib/ai-settings";

import { startAnalysis } from "./actions";
import { describeRun } from "./progress-text";

const POLL_MS = 1500;

export function AnalyzeButton({
  jobId,
  rerun,
  autoStart = false,
  activeRunId = null,
}: {
  jobId: string;
  rerun: boolean;
  /** Start right away, e.g. just after the job was added. */
  autoStart?: boolean;
  /** A run already going for this job (opened in another tab, or left). */
  activeRunId?: string | null;
}) {
  const router = useRouter();
  const [runId, setRunId] = useState<string | null>(activeRunId);
  const [status, setStatus] = useState<RunStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();

  // The model choice saved in setup (key stays in this browser).
  const [aiFields, setAiFields] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setAiFields(aiFormFields(loadAiSettings()));
    setReady(true);
  }, []);

  const form = (extra: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [k, v] of Object.entries({ ...aiFields, ...extra }))
      data.set(k, v);
    return data;
  };

  function start() {
    setError(null);
    setStatus(null);
    startTransition(async () => {
      const result = await startAnalysis(form({ jobId }));
      if ("error" in result) setError(result.error);
      else setRunId(result.runId);
    });
  }

  // Auto-start once the model settings are loaded, then drop ?analyze=1
  // from the address so a reload doesn't start another run.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || !ready || autoStarted.current || runId) return;
    autoStarted.current = true;
    start();
    window.history.replaceState(null, "", window.location.pathname);
  });

  // Poll the run. Each check also restarts it if its server stopped.
  // biome-ignore lint/correctness/useExhaustiveDependencies: form() reads the settings loaded once on mount
  useEffect(() => {
    if (!runId || !ready) return;
    let stopped = false;
    const check = async () => {
      try {
        const res = await fetch(`/api/analysis-runs/${runId}`, {
          method: "POST",
          body: form(),
        });
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as RunStatusResponse;
        if (stopped) return;
        setStatus(next);
        if (next.status === "DONE") {
          toast.success("Analysis finished");
          setRunId(null);
          router.refresh();
          return;
        }
        if (next.status === "FAILED") {
          setError(next.error ?? "The analysis failed. Try again.");
          setRunId(null);
          router.refresh();
          return;
        }
      } catch {
        // A dropped request: try again on the next tick.
      }
      if (!stopped) timer = setTimeout(check, POLL_MS);
    };
    let timer = setTimeout(check, 300);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [runId, ready, router]);

  // A clock, so a long wait doesn't look frozen.
  const [seconds, setSeconds] = useState(0);
  const working = Boolean(runId) || starting;
  useEffect(() => {
    if (!working) return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [working]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={start}
          variant={rerun ? "outline" : "default"}
          disabled={working || !ready}
        >
          {working ? "Analysing…" : rerun ? "Run again" : "Analyse my fit"}
        </Button>
        {working ? (
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {describeRun(status?.progress ?? null, status)}{" "}
            <span className="tabular-nums">{seconds}s</span>
          </p>
        ) : null}
      </div>
      {working ? (
        <p className="text-xs text-muted-foreground">
          You can leave this page: the analysis keeps running and will be here
          when you come back.
        </p>
      ) : null}
      {status?.needsKey ? (
        <p role="alert" className="text-sm text-partial">
          This analysis uses your own API key, which is only kept in the browser
          you started it from. Open Fitcheck there to finish it.
        </p>
      ) : null}

      {error && !working ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
