import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  allowedOrigin,
  FINGERPRINT,
  findByFingerprint,
  type LookupResult,
  toLookupJob,
} from "@/lib/extension-lookup";

const json = (body: LookupResult | { error: string }, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The browser extension asks whether the job on the current page is one
 * the signed-in person has saved, by a fingerprint of its link.
 */
export async function POST(request: Request) {
  if (!allowedOrigin(request.headers.get("origin")))
    return json({ error: "Not allowed." }, 403);

  const body = (await request.json().catch(() => null)) as {
    fingerprint?: unknown;
  } | null;
  const fingerprint = String(body?.fingerprint ?? "");
  if (!FINGERPRINT.test(fingerprint))
    return json({ error: "Bad fingerprint." }, 400);

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return json({ signedIn: false, job: null });

  const jobs = await db.job.findMany({
    where: { userId: session.user.id, url: { not: null } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      url: true,
      extracted: true,
      analyses: {
        where: { status: "DONE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { score: true, evidence: true },
      },
    },
  });
  const match = await findByFingerprint(jobs, fingerprint);
  return json({ signedIn: true, job: match ? toLookupJob(match) : null });
}
