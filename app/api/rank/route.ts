import { headers } from "next/headers";
import { after } from "next/server";

import { aiChoiceFrom } from "@/lib/ai-choice";
import {
  choiceFor,
  needsWorker,
  processRunsInOrder,
} from "@/lib/analysis-queue";
import { auth } from "@/lib/auth";
import { rankedJobsFor } from "@/lib/rank-data";

// A restarted batch can take as long as the analyses themselves.
export const maxDuration = 300;

/**
 * A batch's ranking right now, polled by the Rank page. Like the single-run
 * status check, it also starts again any runs whose server stopped or whose
 * retry is due, own key included (sent by the browser, never stored).
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session)
    return Response.json({ error: "Sign in again." }, { status: 401 });

  const form = await request.formData().catch(() => new FormData());
  const jobIds = form.getAll("jobId").map(String);
  const rows = await rankedJobsFor(session.user.id, jobIds);

  const supplied = aiChoiceFrom(form);
  let needsKey = false;
  const due: string[] = [];
  for (const row of rows) {
    if (!row.run || !needsWorker(row.run)) continue;
    const choice = choiceFor(row.run, supplied);
    if (choice === "needs-key") needsKey = true;
    else due.push(row.run.id);
  }
  if (due.length) after(() => processRunsInOrder(due, supplied));

  return Response.json({
    needsKey,
    rows: rows.map(({ run, evidence: _evidence, ...row }) => ({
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
    })),
  });
}
