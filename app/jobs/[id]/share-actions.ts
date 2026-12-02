"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { newShareToken } from "@/lib/share";
import { track } from "@/lib/track";

export type ShareResult =
  | { ok: true; token: string | null }
  | { ok: false; error: string };

/** The signed-in user's own finished analysis, or null. */
async function ownAnalysis(analysisId: string, userId: string) {
  return db.analysis.findFirst({
    where: { id: analysisId, status: "DONE", job: { userId } },
    select: { id: true, jobId: true, shareToken: true },
  });
}

/** Makes a public link for one report. Sharing again returns the same link. */
export async function shareReport(analysisId: string): Promise<ShareResult> {
  const session = await getSession();
  if (!session)
    return { ok: false, error: "Your session ended. Sign in again." };
  const analysis = await ownAnalysis(analysisId, session.user.id);
  if (!analysis) return { ok: false, error: "That report wasn't found." };
  if (analysis.shareToken) return { ok: true, token: analysis.shareToken };

  const token = newShareToken();
  await db.analysis.update({
    where: { id: analysis.id },
    data: { shareToken: token, sharedAt: new Date() },
  });
  await track({ name: "share_created", userId: session.user.id });
  revalidatePath(`/jobs/${analysis.jobId}`);
  return { ok: true, token };
}

/** Turns the link off for good: the old address stops working. */
export async function stopSharing(analysisId: string): Promise<ShareResult> {
  const session = await getSession();
  if (!session)
    return { ok: false, error: "Your session ended. Sign in again." };
  const analysis = await ownAnalysis(analysisId, session.user.id);
  if (!analysis) return { ok: false, error: "That report wasn't found." };

  await db.analysis.update({
    where: { id: analysis.id },
    data: { shareToken: null, sharedAt: null },
  });
  await track({ name: "share_stopped", userId: session.user.id });
  revalidatePath(`/jobs/${analysis.jobId}`);
  return { ok: true, token: null };
}
