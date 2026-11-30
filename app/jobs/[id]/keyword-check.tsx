import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Evidence } from "@/lib/agent/evidence";
import { db } from "@/lib/db";
import type { JobExtraction } from "@/lib/job-extraction";
import { type KeywordTerm, keywordCheck } from "@/lib/keywords";
import { readTailored } from "@/lib/saved-tailoring";

/**
 * Which of the post's terms the CV uses. Runs on the CV edited for this
 * job when there is one, so edits show up here straight away.
 */
export async function KeywordCheckCard({
  jobId,
  userId,
  job,
}: {
  jobId: string;
  userId: string;
  job: JobExtraction;
}) {
  const [analysis, profile] = await Promise.all([
    db.analysis.findFirst({
      where: { jobId, status: "DONE" },
      orderBy: { createdAt: "desc" },
      select: { evidence: true, tailored: true },
    }),
    db.profile.findUnique({ where: { userId }, select: { cvText: true } }),
  ]);
  if (!profile?.cvText || !job.stack.length) return null;

  const edited = readTailored(analysis?.tailored)?.cv?.text;
  const result = keywordCheck(
    job,
    (analysis?.evidence ?? []) as Evidence[],
    edited ?? profile.cvText,
  );
  const must = result.present.filter((t) => t.mustHave).length;
  const mustTotal = [
    ...result.present,
    ...result.addThese,
    ...result.missing,
  ].filter((t) => t.mustHave).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Keyword check</CardTitle>
        <CardDescription>
          Many employers filter CVs by the post's exact words before a person
          reads them. Checked against{" "}
          {edited ? "your CV for this job" : "the CV in Set up"}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-sm">
          {mustTotal ? (
            <>
              Your CV uses{" "}
              <strong>
                {must} of {mustTotal}
              </strong>{" "}
              must-have terms ({result.coverage}%), and {result.present.length}{" "}
              of {result.total} terms in the post.
            </>
          ) : (
            <>
              Your CV uses{" "}
              <strong>
                {result.present.length} of {result.total}
              </strong>{" "}
              terms in the post ({result.coverage}%).
            </>
          )}
        </p>

        {result.addThese.length ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">
              Add these words: you have the proof
            </h3>
            <ul className="flex flex-col gap-1.5 text-sm">
              {result.addThese.map((t) => (
                <li
                  key={t.term}
                  className="flex flex-wrap items-baseline gap-x-2"
                >
                  <span className="font-medium">{t.term}</span>
                  {t.mustHave ? <MustHave /> : null}
                  <span className="text-muted-foreground">
                    {t.proof?.status === "met" ? "Proven" : "Partly proven"}
                    {t.proof?.ref ? (
                      <>
                        {" in "}
                        <code className="font-mono text-xs">{t.proof.ref}</code>
                      </>
                    ) : null}
                    , but your CV doesn't say it.
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <TermList title="In your CV" terms={result.present} tone="met" />
        <TermList
          title="Not in your CV"
          note="Only add these if they're true for you."
          terms={result.missing}
          tone="muted"
        />
      </CardContent>
    </Card>
  );
}

function MustHave() {
  return <span className="text-xs text-muted-foreground">(must have)</span>;
}

function TermList({
  title,
  note,
  terms,
  tone,
}: {
  title: string;
  note?: string;
  terms: KeywordTerm[];
  tone: "met" | "muted";
}) {
  if (!terms.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">
        {title}{" "}
        <span className="font-normal text-muted-foreground">
          ({terms.length})
        </span>
      </h3>
      {note ? (
        <p className="-mt-1 text-xs text-muted-foreground">{note}</p>
      ) : null}
      <ul className="flex flex-wrap gap-1.5">
        {terms.map((t) => (
          <li key={t.term}>
            <Badge
              variant={tone === "met" ? "secondary" : "outline"}
              className={tone === "met" ? "text-met" : "text-muted-foreground"}
            >
              {tone === "met" ? "✓ " : ""}
              {t.term}
              {t.mustHave ? " *" : ""}
            </Badge>
          </li>
        ))}
      </ul>
      {terms.some((t) => t.mustHave) ? (
        <p className="text-xs text-muted-foreground">* must have</p>
      ) : null}
    </section>
  );
}
