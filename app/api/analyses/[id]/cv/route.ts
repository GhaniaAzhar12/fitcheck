import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { applyDocxEdits } from "@/lib/cv-docx";
import { readCvStyle } from "@/lib/cv-style";
import { cvFingerprint, tidyCv } from "@/lib/cv-text";
import { db } from "@/lib/db";
import { JobExtraction } from "@/lib/job-extraction";
import { readTailored } from "@/lib/saved-tailoring";
import { cvFileName, tailoredCvDocx, tailoredCvPdf } from "@/lib/tailored-cv";
import { track } from "@/lib/track";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

const TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

/**
 * Downloads the CV as edited for this job: ?format=pdf (default) or docx.
 * A Word CV comes back as the person's own file with only the words
 * changed. Otherwise the CV is laid out in the uploaded CV's font, sizes and
 * colours. Before any edit is saved, it's the CV from Set up.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/analyses/[id]/cv">,
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return fail(401, "Your session ended. Sign in again.");

  const format = new URL(request.url).searchParams.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "docx")
    return fail(400, "Choose pdf or docx.");

  const { id } = await params;
  // Only analyses of the signed-in user's own jobs.
  const analysis = await db.analysis.findFirst({
    where: { id, status: "DONE", job: { userId: session.user.id } },
    select: { tailored: true, job: { select: { extracted: true } } },
  });
  if (!analysis) return fail(404, "That analysis wasn't found.");

  const job = JobExtraction.safeParse(analysis.job.extracted);
  if (!job.success)
    return fail(422, "This job's requirements couldn't be read.");

  const profile = await db.profile.findUnique({
    where: { userId: session.user.id },
    select: { cvText: true, cvFile: true, cvFileType: true, cvStyle: true },
  });
  const edit = readTailored(analysis.tailored)?.cv;
  if (!edit && !profile?.cvText)
    return fail(404, "Upload your CV in Set up first.");

  const isWord = profile?.cvFileType === "docx" && profile.cvFile;
  const text =
    edit?.text ??
    (isWord ? (profile?.cvText ?? "") : tidyCv(profile?.cvText ?? ""));
  const style = readCvStyle(profile?.cvStyle);

  let file: Uint8Array;
  const wordInPlace = Boolean(
    format === "docx" &&
      isWord &&
      profile?.cvText &&
      // Only edit the Word file in place if the edit was made from it.
      (!edit || edit.source === cvFingerprint(profile.cvText)),
  );
  if (wordInPlace && profile?.cvFile) {
    file = applyDocxEdits(new Uint8Array(profile.cvFile as Uint8Array), text);
  } else {
    file =
      format === "pdf"
        ? await tailoredCvPdf(text, style)
        : await tailoredCvDocx(text, style);
  }
  const name = cvFileName(job.data.company, job.data.title, format);

  await track({
    name: "download",
    userId: session.user.id,
    props: { what: "cv", format, inPlace: wordInPlace },
  });

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
