import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CardSkeleton } from "@/components/skeletons";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getInsights, isAdmin } from "@/lib/insights";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Insights · Fitcheck",
  robots: { index: false },
};

const DAYS = 30;
const n = (x: number) => x.toLocaleString("en-GB");
const pct = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : "–";

const KIND: Record<string, string> = {
  IDEA: "Idea",
  PROBLEM: "Problem",
  PRAISE: "Praise",
};

export default function InsightsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Insights</h1>
        <p className="text-muted-foreground">
          How people use Fitcheck, last {DAYS} days. Cookie-free: visits are
          counted per browser tab, with no IP address or tracker.
        </p>
      </div>
      <Suspense fallback={<CardSkeleton lines={8} />}>
        <Report />
      </Suspense>
    </main>
  );
}

async function Report() {
  const { user } = await requireSession();
  // Not a 403: other people shouldn't learn the page exists.
  if (!isAdmin(user.email)) notFound();

  const data = await getInsights(DAYS);
  const top = Math.max(1, ...data.dailyVisits.map((d) => d.visits));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Funnel</CardTitle>
          <CardDescription>
            People who did each step in the period, and how many of the step
            before them.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-2">
            {data.funnel.map((step, i) => {
              const first = data.funnel[0].people || 1;
              const prev = i ? data.funnel[i - 1].people : step.people;
              return (
                <li key={step.label} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>{step.label}</span>
                    <span className="tabular-nums">
                      <strong>{n(step.people)}</strong>
                      {i ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {pct(step.people, prev)} of previous
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-foreground/80"
                      style={{
                        width: `${Math.min(100, (100 * step.people) / first)}%`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            "Visited" counts tab visits, so one person on two days counts twice.
            "Uploaded a CV" counts CV changes in the period.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Visits per day</CardTitle>
          <CardDescription>
            {n(data.visits)} visits, {n(data.pageViews)} page views.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div
            className="flex h-24 items-end gap-0.5"
            role="img"
            aria-label={`Visits per day over ${DAYS} days, highest ${top}`}
          >
            {data.dailyVisits.map((d) => (
              <div
                key={d.day}
                title={`${d.day}: ${d.visits}`}
                className="min-h-px flex-1 rounded-t-sm bg-foreground/70"
                style={{ height: `${(100 * d.visits) / top}%` }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>{data.dailyVisits[0]?.day}</span>
            <span>{data.dailyVisits.at(-1)?.day}</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Jobs and analyses</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {data.jobsBySource.length ? (
              data.jobsBySource.map((s) => (
                <div key={s.source} className="flex justify-between gap-3">
                  <span>Jobs added by {s.source}</span>
                  <span className="tabular-nums">{n(s.count)}</span>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No jobs added yet.</p>
            )}
            <div className="flex justify-between gap-3 border-t pt-2">
              <span>Analyses finished</span>
              <span className="tabular-nums">{n(data.analyses.done)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Analyses failed</span>
              <span className="tabular-nums">
                {n(data.analyses.failed)} (
                {pct(
                  data.analyses.failed,
                  data.analyses.done + data.analyses.failed,
                )}
                )
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Downloads</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {data.downloads.length ? (
              data.downloads.map((d) => (
                <div
                  key={`${d.what}-${d.format}`}
                  className="flex justify-between gap-3"
                >
                  <span>
                    {d.what === "cv" ? "CV" : "Cover letter"},{" "}
                    {d.format === "docx" ? "Word" : "PDF"}
                  </span>
                  <span className="tabular-nums">{n(d.count)}</span>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No downloads yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top pages</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {data.topPages.length ? (
            data.topPages.map((p) => (
              <div key={p.path} className="flex justify-between gap-3">
                <code className="truncate font-mono text-xs">{p.path}</code>
                <span className="tabular-nums">{n(p.views)}</span>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground">No page views yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Feedback</CardTitle>
          <CardDescription>The latest 50 messages.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.feedback.length ? (
            <ul className="flex flex-col divide-y">
              {data.feedback.map((f) => (
                <li key={f.id} className="flex flex-col gap-1 py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge
                      variant={
                        f.kind === "PROBLEM" ? "destructive" : "secondary"
                      }
                    >
                      {KIND[f.kind] ?? f.kind}
                    </Badge>
                    <span>{f.user}</span>
                    {f.path ? (
                      <code className="font-mono">{f.path}</code>
                    ) : null}
                    <span>
                      {f.createdAt.toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{f.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No feedback yet. The Feedback button is in the header for
              signed-in users.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
