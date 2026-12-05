"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { AddJobError, addJob, findExistingJob } from "@/lib/add-job";
import { aiChoiceFrom } from "@/lib/ai-choice";
import { getSession } from "@/lib/session";

export type CreateJobState = {
  error?: string;
  /** Echoed back so the form keeps what the user typed. */
  url?: string;
  text?: string;
};

const MAX_TEXT = 50_000;

const Input = z
  .object({
    url: z.string().trim().max(2_000, "That link is too long."),
    text: z.string().trim().max(MAX_TEXT, "That text is too long."),
  })
  .refine((v) => v.url || v.text, {
    message: "Paste a job link or the job text.",
  });

export async function createJob(
  _prev: CreateJobState,
  formData: FormData,
): Promise<CreateJobState> {
  const raw = {
    url: String(formData.get("url") ?? ""),
    text: String(formData.get("text") ?? ""),
  };

  const session = await getSession();
  if (!session) return { ...raw, error: "Your session ended. Sign in again." };

  const parsed = Input.safeParse(raw);
  if (!parsed.success) {
    return { ...raw, error: parsed.error.issues[0]?.message };
  }
  const { url, text } = parsed.data;

  // Already saved? Open it instead of making a duplicate (and spending tokens).
  const existingId = await findExistingJob(session.user.id, url, text);
  if (existingId) redirect(`/jobs/${existingId}?existing=1`);

  // The visitor's own key (if any) is used for this call only.
  let jobId: string;
  try {
    const added = await addJob({
      userId: session.user.id,
      url,
      text,
      aiChoice: aiChoiceFrom(formData),
      source:
        formData.get("source") === "extension"
          ? "extension"
          : formData.get("source") === "bookmarklet"
            ? "bookmarklet"
            : text
              ? "paste"
              : "link",
    });
    jobId = added.jobId;
  } catch (error) {
    return {
      ...raw,
      error:
        error instanceof AddJobError
          ? error.message
          : "Something went wrong reading that job. Try again.",
    };
  }

  // Outside try/catch: redirect() works by throwing.
  // ?analyze=1 starts the fit analysis on arrival: paste → verdict in one go.
  redirect(`/jobs/${jobId}?analyze=1`);
}
