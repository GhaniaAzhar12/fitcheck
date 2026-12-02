import "server-only";

import { db } from "@/lib/db";

import { isShareToken, type SharedReport, toSharedReport } from "./share";

/** A shared report by its token, or null if it isn't (or is no longer) shared. */
export async function findSharedReport(
  token: string,
): Promise<SharedReport | null> {
  if (!isShareToken(token)) return null;
  const row = await db.analysis.findUnique({
    where: { shareToken: token },
    select: {
      status: true,
      score: true,
      report: true,
      evidence: true,
      createdAt: true,
      job: { select: { extracted: true } },
    },
  });
  if (!row || row.status !== "DONE") return null;
  return toSharedReport(row);
}
