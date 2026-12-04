"use client";

import { useActionState, useEffect, useId, useState } from "react";

import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { aiFormFields, loadAiSettings } from "@/lib/ai-settings";
import {
  CHANNEL_LABEL,
  CHANNELS,
  type Channel,
  KIND_LABEL,
  LIMITS,
  OUTREACH_KINDS,
  type OutreachKind,
  type SavedOutreach,
} from "@/lib/outreach";

import { draftOutreach, type OutreachState } from "./tailor-actions";
import { Unverified } from "./unverified-numbers";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

export function OutreachPanel({
  analysisId,
  saved,
}: {
  analysisId: string;
  /** Drafts written before, one per kind. */
  saved: SavedOutreach | null;
}) {
  const [state, formAction, pending] = useActionState<OutreachState, FormData>(
    draftOutreach,
    { drafts: saved?.drafts ?? {} },
  );
  const [kind, setKind] = useState<OutreachKind>("recruiter");
  const [channel, setChannel] = useState<Channel>("linkedin-note");
  const [aiFields, setAiFields] = useState<Record<string, string>>({});
  useEffect(() => setAiFields(aiFormFields(loadAiSettings())), []);
  const id = useId();

  const draft = state.drafts?.[kind];
  // The person's own edits; reset whenever a new draft arrives.
  const [text, setText] = useState(draft?.body ?? "");
  useEffect(() => setText(draft?.body ?? ""), [draft?.body]);

  const limit = draft ? LIMITS[draft.channel] : LIMITS[channel];
  const over = text.length > limit;
  const copyText = draft?.subject
    ? `Subject: ${draft.subject}\n\n${text}`
    : text;

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-3">
        <input type="hidden" name="analysisId" value={analysisId} />
        {Object.entries(aiFields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div className="grid gap-3 sm:grid-cols-2">
          <label
            className="flex flex-col gap-1.5 text-sm"
            htmlFor={`${id}-kind`}
          >
            <span className="font-medium">Message</span>
            <select
              id={`${id}-kind`}
              name="kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as OutreachKind)}
              className={selectClass}
            >
              {OUTREACH_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label
            className="flex flex-col gap-1.5 text-sm"
            htmlFor={`${id}-channel`}
          >
            <span className="font-medium">Where</span>
            <select
              id={`${id}-channel`}
              name="channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value as Channel)}
              className={selectClass}
            >
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm" htmlFor={`${id}-name`}>
          <span className="font-medium">
            Their name{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </span>
          <Input
            id={`${id}-name`}
            name="recipientName"
            maxLength={60}
            autoComplete="off"
            placeholder="Leave empty if you don't know it"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            variant={draft ? "outline" : "default"}
            disabled={pending}
          >
            {pending ? "Writing…" : draft ? "Write a new one" : "Write it"}
          </Button>
          {pending ? (
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Usually 3–15 seconds.
            </p>
          ) : null}
        </div>
      </form>

      {state.error && !pending ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {state.error}
        </p>
      ) : null}

      {draft ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            {CHANNEL_LABEL[draft.channel]}
            {draft.recipientName ? ` to ${draft.recipientName}` : ""}
          </p>
          {draft.subject ? (
            <p className="text-sm">
              <span className="text-muted-foreground">Subject:</span>{" "}
              {draft.subject}
            </p>
          ) : null}
          <Textarea
            aria-label="Message text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-40 leading-relaxed"
          />
          <div className="flex items-center justify-between gap-3">
            <p
              className={`text-xs ${over ? "text-destructive" : "text-muted-foreground"}`}
            >
              {text.length} / {limit} characters
              {over ? " · too long for this channel" : ""}
              {draft.trimmed && !over ? " · shortened to fit" : ""}
            </p>
            <CopyButton text={copyText} />
          </div>
          <Unverified numbers={draft.unverified} />
          <p className="text-xs text-muted-foreground">
            Written from your CV and the requirements you meet. Read it before
            you send it, and send it yourself: Fitcheck never sends anything.
          </p>
        </div>
      ) : null}
    </div>
  );
}
