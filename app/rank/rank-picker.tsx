"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { aiFormFields, loadAiSettings } from "@/lib/ai-settings";

import { startRanking } from "./actions";

export type PickableJob = {
  id: string;
  title: string;
  company: string | null;
  /** Latest finished score, or null if it still needs an analysis. */
  score: number | null;
};

const MAX = 10;

export function RankPicker({
  jobs,
  freeLeft,
  credits,
  initial = [],
}: {
  jobs: PickableJob[];
  freeLeft: number;
  credits: number;
  initial?: string[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const [links, setLinks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [aiFields, setAiFields] = useState<Record<string, string>>({});
  useEffect(() => setAiFields(aiFormFields(loadAiSettings())), []);

  const linkCount = links
    .split(/\s+/)
    .filter((l) => /^https?:\/\//i.test(l)).length;
  const total = picked.size + linkCount;
  const needed =
    jobs.filter((j) => picked.has(j.id) && j.score === null).length + linkCount;
  const ownKey = Boolean(aiFields.aiKey) || aiFields.aiProvider === "ollama";
  const covered = ownKey ? Number.POSITIVE_INFINITY : freeLeft + credits;

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size + linkCount < MAX) next.add(id);
      return next;
    });
  }

  function submit() {
    setError(null);
    const data = new FormData();
    for (const id of picked) data.append("jobId", id);
    data.set("links", links);
    for (const [k, v] of Object.entries(aiFields)) data.set(k, v);
    start(async () => {
      const result = await startRanking(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      for (const e of result.linkErrors) toast.error(`${e.url}: ${e.error}`);
      router.replace(`/rank?jobs=${result.jobIds.join(",")}`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {jobs.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Your saved jobs</legend>
          <ul className="flex max-h-96 flex-col divide-y overflow-auto rounded-lg border">
            {jobs.map((job) => (
              <li key={job.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-muted/40">
                  <input
                    type="checkbox"
                    checked={picked.has(job.id)}
                    onChange={() => toggle(job.id)}
                    disabled={!picked.has(job.id) && total >= MAX}
                    className="size-4 accent-foreground"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{job.title}</span>
                    {job.company ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {job.company}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {job.score === null ? "needs analysis" : `${job.score}/100`}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="links" className="text-sm font-medium">
          Or paste job links, one per line
        </label>
        <Textarea
          id="links"
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          placeholder={
            "https://jobs.example.com/frontend-engineer\nhttps://boards.example.com/123"
          }
          className="min-h-24 font-mono text-xs"
          disabled={pending}
        />
        <p className="text-xs text-muted-foreground">
          LinkedIn and Indeed block automatic reading: add those with the
          bookmarklet or by pasting the text on New job, then pick them above.
        </p>
      </div>

      <div className="flex flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2.5 text-sm">
        <p>
          <strong>{total}</strong> of {MAX} jobs picked ·{" "}
          {needed ? (
            <>
              <strong>{needed}</strong> {needed === 1 ? "needs" : "need"} an
              analysis
            </>
          ) : (
            "all already analysed, so ranking is free"
          )}
        </p>
        {needed ? (
          <p className="text-xs text-muted-foreground">
            {ownKey
              ? "Your own key or local model pays for these: no limit."
              : `You have ${freeLeft} free analys${freeLeft === 1 ? "is" : "es"} left today${credits ? ` and ${credits} credit${credits === 1 ? "" : "s"}` : ""}.`}
          </p>
        ) : null}
        {needed > covered ? (
          <p className="text-xs text-partial">
            {needed - covered} job{needed - covered === 1 ? "" : "s"} will stop
            at "out of free analyses". Add your own key in Set up, buy credits,
            or pick fewer new jobs.
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button onClick={submit} disabled={pending || total < 2}>
          {pending
            ? linkCount
              ? `Reading ${linkCount} link${linkCount === 1 ? "" : "s"}…`
              : "Starting…"
            : `Rank ${total || ""} jobs`.replace("  ", " ")}
        </Button>
      </div>
    </div>
  );
}
