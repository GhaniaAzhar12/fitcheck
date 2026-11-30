"use server";

import { z } from "zod";

import { db } from "@/lib/db";
import { routePattern } from "@/lib/events";
import { getSession } from "@/lib/session";
import { track } from "@/lib/track";

const Input = z.object({
  kind: z.enum(["IDEA", "PROBLEM", "PRAISE"]),
  message: z
    .string()
    .trim()
    .min(3, "Write a few words first.")
    .max(2_000, "Keep it under 2,000 characters."),
  path: z.string().max(300).optional(),
});

/** Per user, so one person can't flood the inbox. */
const MAX_PER_HOUR = 10;

export type FeedbackResult = { ok: true } | { ok: false; error: string };

export async function sendFeedback(input: {
  kind: string;
  message: string;
  path?: string;
}): Promise<FeedbackResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Sign in to send feedback." };

  const parsed = Input.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the message.",
    };
  }

  const recent = await db.feedback.count({
    where: {
      userId: session.user.id,
      createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) },
    },
  });
  if (recent >= MAX_PER_HOUR) {
    return {
      ok: false,
      error: "Thanks! That's plenty for now. Try again in an hour.",
    };
  }

  const path = parsed.data.path ? routePattern(parsed.data.path) : null;
  await db.feedback.create({
    data: {
      userId: session.user.id,
      kind: parsed.data.kind,
      message: parsed.data.message,
      path,
    },
  });
  await track({
    name: "feedback_sent",
    userId: session.user.id,
    path,
    props: { kind: parsed.data.kind.toLowerCase() },
  });
  return { ok: true };
}
