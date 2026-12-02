import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EvidenceList } from "@/components/evidence-list";
import { CardSkeleton } from "@/components/skeletons";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { parseReport } from "@/lib/report-blocks";
import { VERDICT_LABEL } from "@/lib/share";
import { findSharedReport } from "@/lib/shared-report";

const VERDICT_STYLE = {
  apply: "border-met/30 bg-met/10 text-met",
  plan: "border-partial/30 bg-partial/10 text-partial",
  skip: "border-gap/30 bg-gap/10 text-gap",
} as const;

export async function generateMetadata({
  params,
}: PageProps<"/r/[token]">): Promise<Metadata> {
  const report = await findSharedReport((await params).token);
  // Shared reports are personal: links work, but search engines skip them.
  const robots = { index: false, follow: false };
  if (!report) return { title: "Report not found · Fitcheck", robots };
  const at = report.job.company ? ` at ${report.job.company}` : "";
  const title = `${report.score ?? "–"}/100 fit for ${report.job.title}${at}`;
  const description = `${report.verdict ? `${VERDICT_LABEL[report.verdict]}. ` : ""}${report.counts.met} requirements proven, ${report.counts.partial} partly, ${report.counts.gap} gaps. Checked with Fitcheck.`;
  return {
    title: `${title} · Fitcheck`,
    description,
    robots,
    openGraph: { title, description, type: "article", siteName: "Fitcheck" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function SharedReportPage({ params }: PageProps<"/r/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-12">
      <Suspense fallback={<CardSkeleton lines={8} />}>
        <Report params={params} />
      </Suspense>
    </main>
  );
}

async function Report({ params }: Pick<PageProps<"/r/[token]">, "params">) {
  const report = await findSharedReport((await params).token);
  if (!report) notFound();

  const { job, counts } = report;
  const facts = [
    job.seniority !== "unknown" && job.seniority,
    job.remote !== "unknown" && job.remote,
    job.location,
  ]
    .filter((f): f is string => Boolean(f))
    .join(" · ");
  const blocks = report.report ? parseReport(report.report) : [];

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Shared fit report</p>
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {job.title}
          {job.company ? (
            <span className="text-muted-foreground"> at {job.company}</span>
          ) : null}
        </h1>
        {facts ? (
          <p className="text-sm capitalize text-muted-foreground">{facts}</p>
        ) : null}
      </div>

      <Card>
        <CardHeader className="gap-2">
          <CardTitle>Fit analysis</CardTitle>
          <CardDescription>
            Checked{" "}
            {report.createdAt.toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            against the person's own CV and code. Every claim names its source.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className="text-4xl font-semibold tabular-nums">
              {report.score ?? "–"}
              <span className="text-lg font-normal text-muted-foreground">
                /100
              </span>
            </p>
            <p className="pb-1 text-sm text-muted-foreground">
              {counts.met} met · {counts.partial} partial · {counts.gap} gap
            </p>
          </div>

          {blocks.length ? (
            <section
              aria-label="Fit report"
              className="flex flex-col gap-2 text-sm leading-relaxed"
            >
              {blocks.map((block, i) => {
                const key = `${i}-${block.type}`;
                if (block.type === "verdict")
                  return (
                    <p
                      key={key}
                      className={`w-fit rounded-lg border px-3 py-1.5 text-base font-semibold ${
                        block.verdict
                          ? VERDICT_STYLE[block.verdict]
                          : "border-border"
                      }`}
                    >
                      {block.label}
                    </p>
                  );
                if (block.type === "heading")
                  return (
                    <h2 key={key} className="pt-2 font-semibold">
                      {block.text}
                    </h2>
                  );
                if (block.type === "bullet")
                  return (
                    <p key={key} className="flex gap-2 pl-1">
                      <span aria-hidden className="text-muted-foreground">
                        •
                      </span>
                      <span>{block.text}</span>
                    </p>
                  );
                return <p key={key}>{block.text}</p>;
              })}
            </section>
          ) : null}

          <h2 className="border-t pt-4 text-sm font-semibold">
            Evidence for each requirement
          </h2>
          <EvidenceList evidence={report.evidence} className="-mt-2" />
        </CardContent>
      </Card>

      <section className="flex flex-col items-start gap-3 rounded-xl border bg-card px-5 py-5">
        <h2 className="text-lg font-semibold tracking-tight">
          Find out if you fit the job before you apply
        </h2>
        <p className="text-sm text-muted-foreground">
          Paste a job post. Fitcheck checks your CV, and your code if you write
          code, against every requirement and shows the proof. Free to use.
        </p>
        <Link href="/" className={buttonVariants()}>
          Check your own fit
        </Link>
      </section>
    </>
  );
}
