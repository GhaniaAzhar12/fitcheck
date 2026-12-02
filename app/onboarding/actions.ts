"use server";

import { APICallError, generateText } from "ai";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { aiChoiceFrom } from "@/lib/ai-choice";
import { saveCvChunks } from "@/lib/cv-chunks";
import { readCvFile } from "@/lib/cv-file";
import { CvError } from "@/lib/cv-pdf";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { GitHubError, listPublicRepos } from "@/lib/github";
import { getModel } from "@/lib/model";
import { MAX_REPOS, MIN_REPOS, minReposFor } from "@/lib/onboarding";
import { getSession } from "@/lib/session";
import { telemetry } from "@/lib/telemetry";
import { recordUsage } from "@/lib/usage";

export type UploadCvState = { error?: string; saved?: boolean };

export async function uploadCv(
  _prev: UploadCvState,
  formData: FormData,
): Promise<UploadCvState> {
  const session = await getSession();
  if (!session) return { error: "Your session ended. Sign in again." };

  const file = formData.get("cv");
  if (!(file instanceof File))
    return { error: "Choose a PDF or Word file first." };

  try {
    const cv = await readCvFile(file);
    const saved = {
      cvText: cv.text,
      cvFileName: cv.fileName,
      cvPages: cv.pages,
      cvFile: cv.bytes,
      cvFileType: cv.type,
      cvStyle: cv.style ?? Prisma.JsonNull,
    };
    await db.profile.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id, ...saved },
      update: saved,
    });
    // Searchable chunks for the new CV. A failure here doesn't fail the
    // upload: the next analysis syncs the chunks with the saved CV.
    await saveCvChunks(session.user.id, cv.text).catch((error) =>
      console.error(
        "[uploadCv] couldn't save CV chunks",
        error instanceof Error ? error.message : error,
      ),
    );
  } catch (error) {
    if (error instanceof CvError) return { error: error.message };
    console.error("[uploadCv]", error);
    return { error: "Something went wrong saving your CV. Try again." };
  }

  revalidatePath("/onboarding");
  return { saved: true };
}

export type CheckKeyState = { ok?: boolean; error?: string };

/** Sends one tiny prompt with the visitor's own key to check it works. */
export async function checkApiKey(
  _prev: CheckKeyState,
  formData: FormData,
): Promise<CheckKeyState> {
  const session = await getSession();
  if (!session) return { error: "Your session ended. Sign in again." };

  const choice = aiChoiceFrom(formData);
  if (!choice?.apiKey) return { error: "Paste a valid API key first." };

  const started = Date.now();
  const { provider, model, modelId } = getModel(choice);
  try {
    const { usage } = await generateText({
      telemetry: telemetry("check-api-key"),
      model,
      prompt: "Reply with the word OK.",
      maxOutputTokens: 5,
      abortSignal: AbortSignal.timeout(30_000),
    });
    await recordUsage({
      userId: session.user.id,
      kind: "KEY_CHECK",
      provider,
      model: modelId,
      aiChoice: choice,
      inputTokens: usage.inputTokens ?? 0,
      outputTokens: usage.outputTokens ?? 0,
      ms: Date.now() - started,
    });
    return { ok: true };
  } catch (error) {
    if (APICallError.isInstance(error)) {
      if (
        error.statusCode === 400 ||
        error.statusCode === 401 ||
        error.statusCode === 403
      ) {
        return { error: "That key was rejected. Check you copied all of it." };
      }
      if (error.statusCode === 429) {
        return { error: "That key has no quota left right now." };
      }
    }
    return {
      error: "Couldn't check the key right now. Try again in a moment.",
    };
  }
}

export type SaveReposState = { error?: string; selected?: string[] };

export async function saveRepos(
  _prev: SaveReposState,
  formData: FormData,
): Promise<SaveReposState> {
  const selected = [...new Set(formData.getAll("repos").map(String))];

  const session = await getSession();
  if (!session)
    return { selected, error: "Your session ended. Sign in again." };

  try {
    // Never trust the form: only the user's own public repos are allowed.
    const available = await listPublicRepos(session.user.id);
    const allowed = new Set(available.map((r) => r.fullName));
    if (selected.some((name) => !allowed.has(name))) {
      return { selected, error: "Pick repos from your own list." };
    }

    const min = minReposFor(available.length);
    if (selected.length < min || selected.length > MAX_REPOS) {
      return {
        selected,
        error:
          min === MIN_REPOS
            ? `Pick between ${MIN_REPOS} and ${MAX_REPOS} repos.`
            : `Pick at least ${min} repo${min === 1 ? "" : "s"}.`,
      };
    }

    const updated = await db.profile.updateMany({
      where: { userId: session.user.id },
      data: { repos: selected, cvOnly: false },
    });
    if (updated.count === 0) {
      return { selected, error: "Upload your CV first (step 1)." };
    }
  } catch (error) {
    if (error instanceof GitHubError) return { selected, error: error.message };
    console.error("[saveRepos]", error);
    return {
      selected,
      error: "Something went wrong saving your repos. Try again.",
    };
  }

  redirect("/onboarding?step=3");
}

/**
 * Finishes step 2 without GitHub: the analysis uses the CV alone. Any
 * repos chosen before are cleared, so nothing is read from GitHub.
 */
export async function chooseCvOnly(): Promise<void> {
  const session = await getSession();
  if (!session) redirect("/");
  const updated = await db.profile.updateMany({
    where: { userId: session.user.id },
    data: { cvOnly: true, repos: [] },
  });
  redirect(updated.count ? "/onboarding?step=3" : "/onboarding?step=1");
}
