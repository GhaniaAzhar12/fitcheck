import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CardSkeleton } from "@/components/skeletons";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { creditBalance } from "@/lib/credits";
import { db } from "@/lib/db";
import { JobExtraction } from "@/lib/job-extraction";
import { MAX_BATCH, rankedJobsFor } from "@/lib/rank-data";
import { requireSession } from "@/lib/session";
import { FREE_ANALYSES_PER_DAY, freeAnalysesToday } from "@/lib/usage";

import { type PickableJob, RankPicker } from "./rank-picker";
import { RankResults, type ResultRow } from "./rank-results";

export const metadata: Metadata = { title: "Rank jobs · Fitcheck" };

// Starting a batch can run analyses after responding (after()).
export const maxDuration = 300;

export default function RankPage({ searchParams }: PageProps<"/rank">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-1">
        <Link
          href="/dashboard"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Dashboard
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Which jobs should you apply to?
        </h1>
        <p className="text-muted-foreground">
          Pick up to {MAX_BATCH} jobs and Fitcheck ranks them by fit, with the
          reason for each.
        </p>
      </div>
      <Suspense fallback={<CardSkeleton lines={6} />}>
        <Rank searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Rank({
  searchParams,
}: Pick<PageProps<"/rank">, "searchParams">) {
  const { user } = await requireSession();
  const raw = (await searchParams).jobs;
  const jobIds = String(Array.isArray(raw) ? raw[0] : (raw ?? ""))
    .split(",")
    .filter(Boolean)
    .slice(0, MAX_BATCH);

  const [jobs, used, credits, ranked] = await Promise.all([
    db.job.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        extracted: true,
        analyses: {
          where: { status: "DONE" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { score: true },
        },
      },
    }),
    freeAnalysesToday(user.id),
    creditBalance(user.id),
    jobIds.length ? rankedJobsFor(user.id, jobIds) : Promise.resolve([]),
  ]);

  const pickable: PickableJob[] = jobs.map((j) => {
    const e = JobExtraction.safeParse(j.extracted);
    return {
      id: j.id,
      title: e.success ? e.data.title : "Untitled job",
      company: e.success ? e.data.company : null,
      score: j.analyses[0]?.score ?? null,
    };
  });

  const initial: ResultRow[] = ranked.map(({ run, evidence: _e, ...row }) => ({
    ...row,
    run: run
      ? {
          status: run.status,
          attempts: run.attempts,
          progress: run.progress,
          retryAt:
            run.status === "QUEUED" && run.attempts > 0
              ? run.runAfter.toISOString()
              : null,
        }
      : null,
  }));

  return (
    <>
      {initial.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Your ranking</CardTitle>
          </CardHeader>
          <CardContent>
            <RankResults
              key={jobIds.join(",")}
              jobIds={jobIds}
              initial={initial}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>
            {initial.length ? "Rank another set" : "Pick the jobs"}
          </CardTitle>
          <CardDescription>
            Jobs already analysed are ranked straight away, at no cost. New ones
            are analysed one at a time in the background.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RankPicker
            jobs={pickable}
            freeLeft={Math.max(0, FREE_ANALYSES_PER_DAY - used)}
            credits={credits}
            initial={
              initial.length
                ? []
                : pickable
                    .filter((j) => j.score !== null)
                    .slice(0, 5)
                    .map((j) => j.id)
            }
          />
        </CardContent>
      </Card>
    </>
  );
}
