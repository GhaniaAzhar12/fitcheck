import { z } from "zod";

// Short messages to people at the company: a recruiter, a contact who could
// refer you, or a follow-up after applying. The model writes them from the
// CV and evidence; code enforces each channel's length and checks numbers.

export const OUTREACH_KINDS = ["recruiter", "referral", "followup"] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];

export const CHANNELS = ["linkedin-note", "linkedin-message", "email"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Character limits: LinkedIn's own for a connection note, sensible ones else. */
export const LIMITS: Record<Channel, number> = {
  "linkedin-note": 300,
  "linkedin-message": 1_000,
  email: 1_400,
};

export const KIND_LABEL: Record<OutreachKind, string> = {
  recruiter: "Message a recruiter or hiring manager",
  referral: "Ask someone there for a referral",
  followup: "Follow up after applying",
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  "linkedin-note": "LinkedIn connection note (300 characters)",
  "linkedin-message": "LinkedIn message",
  email: "Email",
};

export const OutreachOutput = z.object({
  subject: z
    .string()
    .max(90)
    .nullable()
    .describe("Email subject line; null for LinkedIn"),
  body: z.string().min(40).max(2_000),
});

export type OutreachDraft = {
  kind: OutreachKind;
  channel: Channel;
  recipientName: string | null;
  subject: string | null;
  body: string;
  /** Numbers that aren't in the CV or evidence. */
  unverified: string[];
  /** Cut to fit the channel's limit. */
  trimmed: boolean;
  provider: string;
  modelId: string;
  ms: number;
  generatedAt: string;
};

const Draft = z.object({
  kind: z.enum(OUTREACH_KINDS),
  channel: z.enum(CHANNELS),
  recipientName: z.string().nullable(),
  subject: z.string().nullable(),
  body: z.string(),
  unverified: z.array(z.string()),
  trimmed: z.boolean(),
  provider: z.string(),
  modelId: z.string(),
  ms: z.number(),
  generatedAt: z.string(),
});

export const SavedOutreach = z.object({
  drafts: z.object({
    recruiter: Draft.optional(),
    referral: Draft.optional(),
    followup: Draft.optional(),
  }),
});
export type SavedOutreach = z.infer<typeof SavedOutreach>;

export function readOutreach(value: unknown): SavedOutreach | null {
  const parsed = SavedOutreach.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A name typed by the person: letters, spaces and common name marks only. */
export function cleanName(name: string | null | undefined): string | null {
  const clean = (name ?? "")
    .replace(/[^\p{L}\p{M}' .-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return clean || null;
}

/** Fits text to a limit, keeping whole sentences where it can. */
export function fitToLimit(
  text: string,
  limit: number,
): { text: string; trimmed: boolean } {
  const clean = text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  if (clean.length <= limit) return { text: clean, trimmed: false };
  // One paragraph (a LinkedIn note): drop sentences from the middle, so
  // the opening and the ask at the end both stay.
  if (!clean.includes("\n")) {
    const sentences = clean.split(/(?<=[.?!])\s+/);
    while (sentences.length > 2 && sentences.join(" ").length > limit)
      sentences.splice(-2, 1);
    const kept = sentences.join(" ");
    if (kept.length <= limit) return { text: kept, trimmed: true };
  }
  const cut = clean.slice(0, limit);
  const end = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf("? "),
    cut.lastIndexOf("! "),
    cut.lastIndexOf(".\n"),
  );
  if (end > limit * 0.5)
    return { text: cut.slice(0, end + 1).trim(), trimmed: true };
  return { text: `${cut.slice(0, limit - 1).trimEnd()}…`, trimmed: true };
}

/**
 * The greeting must not name someone the person didn't name: a model that
 * invents "Hi Sarah," gets "Hi," instead.
 */
export function fixGreeting(
  body: string,
  recipientName: string | null,
): string {
  const m = body.match(/^(hi|hello|dear)\s+([^,\n]{1,40}),/i);
  if (!m) return body;
  const named = m[2].trim();
  const allowed =
    recipientName &&
    named.toLowerCase().includes(recipientName.split(" ")[0].toLowerCase());
  if (allowed || /^(there|team|all|hiring team|hiring manager)$/i.test(named))
    return body;
  return body.replace(m[0], `${m[1]},`);
}
