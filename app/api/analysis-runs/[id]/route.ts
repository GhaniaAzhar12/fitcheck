import { headers } from "next/headers";
import { after } from "next/server";

import { aiChoiceFrom } from "@/lib/ai-choice";
import {
  choiceFor,
  needsWorker,
  processRun,
  type RunProgress,
} from "@/lib/analysis-queue";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

// A restarted run can take as long as the analysis itself.
export const maxDuration = 300;

export type RunStatusResponse = {
  status: "QUEUED" | "RUNNING" | "DONE" | "FAILED";
  attempts: number;
  progress: RunProgress | null;
  error: string | null;
  /** When a waiting retry is due, as an ISO time. */
  retryAt: string | null;
  /** The person's own key is needed to carry on (it's never stored). */
  needsKey: boolean;
};

/**
 * The status of one analysis run, polled by the job page. POST, with the
 * page's AI settings, so a run that stalled (its server stopped, or a retry
 * is due) can be started again here, own key included.
 */
export async function POST(
  request: Request,
  { params }: RouteContext<"/api/analysis-runs/[id]">,
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session)
    return Response.json({ error: "Sign in again." }, { status: 401 });

  const { id } = await params;
  const run = await db.analysisRun.findFirst({
    where: { id, userId: session.user.id },
  });
  if (!run) return Response.json({ error: "Not found." }, { status: 404 });

  let needsKey = false;
  if (needsWorker(run)) {
    const form = await request.formData().catch(() => new FormData());
    const choice = choiceFor(run, aiChoiceFrom(form));
    if (choice === "needs-key") needsKey = true;
    else after(() => processRun(run.id, choice));
  }

  return Response.json({
    status: run.status,
    attempts: run.attempts,
    progress: run.progress as RunProgress | null,
    error: run.error,
    retryAt:
      run.status === "QUEUED" && run.attempts > 0
        ? run.runAfter.toISOString()
        : null,
    needsKey,
  } satisfies RunStatusResponse);
}
